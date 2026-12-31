/**
 * Entry point for the JokeBox Express + Socket.IO backend server.
 * Initializes environment config, security/CORS middleware, REST routes,
 * Socket.IO presence, PostgreSQL schema, and graceful error handling.
 */
import http from "http";
import express from "express";
import cors from "cors";

import { env } from "./config/env.js";
import pool, { initDb } from "./config/db.js";
import { apiLimiter } from "./middleware/rateLimiter.js";
import { notFound, errorHandler } from "./middleware/errorMiddleware.js";
import { initSocket, getOnlineVisitorCount } from "./sockets/socketHandler.js";

import authRoutes from "./routes/authRoutes.js";
import jokeRoutes from "./routes/jokeRoutes.js";
import notificationRoutes from "./routes/notificationRoutes.js";

const app = express();
const server = http.createServer(app);

// Attach Socket.IO server and make it accessible to controllers via `req.app.get("io")`
const io = initSocket(server);
app.set("io", io);

// Core middleware
app.use(
  cors({
    origin: env.allowedOrigins,
    credentials: true,
  })
);
app.use(express.json({ limit: "1mb" }));

// Health check (excluded from rate limiting)
app.get("/", (_req, res) => {
  res.json({ status: "ok", service: "JokeBox API" });
});

app.get("/api/health", async (_req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ status: "ok", database: "connected", onlineUsers: getOnlineVisitorCount() });
  } catch {
    res.status(503).json({ status: "degraded", database: "disconnected" });
  }
});

// Rate-limited API routes
app.use("/api", apiLimiter);
app.get("/api/online-users", (_req, res) => {
  res.json({ count: getOnlineVisitorCount() });
});
app.use("/api/auth", authRoutes);
app.use("/api/jokes", jokeRoutes);
app.use("/api/notifications", notificationRoutes);

// 404 & centralized error handling
app.use(notFound);
app.use(errorHandler);

// Start server after verifying DB connectivity and schema
const startServer = async () => {
  try {
    await pool.query("SELECT NOW()");
    await initDb();
    console.log("Database connected and schema verified");

    server.listen(env.port, () => {
      console.log(`JokeBox API running on port ${env.port} (${env.nodeEnv})`);
    });
  } catch (err) {
    console.error("Failed to start server:", err.message);
    process.exit(1);
  }
};

startServer();
