/**
 * PostgreSQL connection pool, schema auto-initializer, and availability tracker.
 * Tracks whether the primary DB is reachable so controllers can seamlessly fall back
 * to the local JSON snapshot store when Supabase/PostgreSQL is paused.
 */
import pkg from "pg";
import { env } from "./env.js";
import { fallbackStore } from "../data/store.js";

const { Pool } = pkg;

const isLocalDb =
  env.databaseUrl &&
  (env.databaseUrl.includes("localhost") || env.databaseUrl.includes("127.0.0.1"));

const pool = new Pool({
  connectionString: env.databaseUrl,
  ssl: isLocalDb ? false : { rejectUnauthorized: false },
  connectionTimeoutMillis: 5000,
});

let dbAvailable = false;
let lastError = null;
let reconnectTimer = null;

export const isDbAvailable = () => dbAvailable;
export const getLastDbError = () => lastError;

export const markDbDown = (err) => {
  if (dbAvailable) {
    console.warn("Primary database unavailable, switching to fallback cache:", err?.message || err);
  }
  dbAvailable = false;
  lastError = err?.message || "Database unavailable";
};

/**
 * Checks whether an error indicates a connectivity/availability problem
 * (as opposed to a normal validation or SQL constraint error).
 */
export const isDbConnectionError = (err) => {
  if (!err) return false;
  const msg = String(err.message || "");
  const code = String(err.code || "");
  return (
    ["ECONNREFUSED", "ENOTFOUND", "ETIMEDOUT", "ECONNRESET", "57P01", "57P03", "08006", "08001"].includes(
      code
    ) ||
    msg.includes("ENOTFOUND") ||
    msg.includes("ECONNREFUSED") ||
    msg.includes("Connection terminated") ||
    msg.includes("timeout exceeded") ||
    msg.includes("tenant/user")
  );
};

/**
 * Ensures all tables and performance indexes exist before accepting live DB traffic.
 */
export const initDb = async () => {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      name VARCHAR(100) NOT NULL,
      email VARCHAR(150) UNIQUE NOT NULL,
      password TEXT NOT NULL,
      role VARCHAR(20) NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS jokes (
      id SERIAL PRIMARY KEY,
      content TEXT NOT NULL,
      author_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      likes INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS comments (
      id SERIAL PRIMARY KEY,
      joke_id INTEGER NOT NULL REFERENCES jokes(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      comment TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS likes (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      joke_id INTEGER NOT NULL REFERENCES jokes(id) ON DELETE CASCADE,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(user_id, joke_id)
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type VARCHAR(30) NOT NULL,
      message TEXT NOT NULL,
      joke_id INTEGER REFERENCES jokes(id) ON DELETE CASCADE,
      is_read BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_jokes_cursor ON jokes (created_at DESC, id DESC);
    CREATE INDEX IF NOT EXISTS idx_comments_joke_id ON comments (joke_id);
    CREATE INDEX IF NOT EXISTS idx_likes_joke_id ON likes (joke_id);
    CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON notifications (user_id, is_read);
  `);
};

/**
 * Takes a lightweight snapshot of live PostgreSQL data into the local fallback store
 * so the cache stays warm whenever the database is online.
 */
export const refreshFallbackSnapshot = async () => {
  try {
    const [jokesRes, commentsRes, usersRes] = await Promise.all([
      pool.query(`
        SELECT j.id, j.content, j.author_id, u.name AS author_name, j.likes, j.created_at
        FROM jokes j
        JOIN users u ON j.author_id = u.id
        ORDER BY j.created_at DESC, j.id DESC
        LIMIT 200
      `),
      pool.query(`
        SELECT c.id, c.joke_id, c.user_id, u.name AS username, c.comment, c.created_at
        FROM comments c
        JOIN users u ON c.user_id = u.id
        ORDER BY c.created_at ASC
        LIMIT 500
      `),
      pool.query(`
        SELECT id, name, email, role, created_at
        FROM users
        LIMIT 200
      `),
    ]);

    fallbackStore.syncFromRows({
      jokes: jokesRes.rows,
      comments: commentsRes.rows,
      users: usersRes.rows,
    });
  } catch (err) {
    console.warn("Snapshot refresh skipped:", err.message);
  }
};

/**
 * Attempts to connect to PostgreSQL and initialize schema/snapshot.
 * Never throws: returns true if online, false if running in fallback mode.
 */
export const tryConnectDb = async () => {
  if (!env.databaseUrl) {
    markDbDown(new Error("DATABASE_URL is not configured"));
    return false;
  }

  try {
    await pool.query("SELECT NOW()");
    await initDb();
    dbAvailable = true;
    lastError = null;
    await refreshFallbackSnapshot();
    console.log("Database connected, schema verified, and fallback snapshot synced");
    return true;
  } catch (err) {
    markDbDown(err);
    return false;
  }
};

/**
 * Periodically checks if a paused/unreachable database has come back online.
 */
export const startDbReconnectMonitor = (intervalMs = 60000) => {
  if (reconnectTimer) return;
  reconnectTimer = setInterval(async () => {
    if (!dbAvailable) {
      await tryConnectDb();
    } else {
      await refreshFallbackSnapshot();
    }
  }, intervalMs);
  reconnectTimer.unref?.();
};

export default pool;
