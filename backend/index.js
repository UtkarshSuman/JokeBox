/**
 * Entry point for the JokeBox Express + Socket.IO backend server.
 * Starts gracefully even when PostgreSQL/Supabase is paused by falling back
 * to the persistent JSON cache store, and automatically reconnects in the background.
 */
import http from "http";
import express from "express";
import cors from "cors";

import { env } from "./config/env.js";
import {
  isDbAvailable,
  getLastDbError,
  tryConnectDb,
  startDbReconnectMonitor,
} from "./config/db.js";
import { fallbackStore } from "./data/store.js";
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
    exposedHeaders: ["X-Data-Source"],
  })
);
app.use(express.json({ limit: "1mb" }));

// Expose active data source header on all API responses
app.use("/api", (_req, res, next) => {
  res.setHeader("X-Data-Source", isDbAvailable() ? "postgres" : "fallback");
  next();
});

// Health check (excluded from rate limiting)
app.get("/", (_req, res) => {
  res.json({
    status: "ok",
    service: "JokeBox API",
    mode: isDbAvailable() ? "postgres" : "fallback",
  });
});

app.get("/api/health", (_req, res) => {
  const connected = isDbAvailable();
  res.json({
    status: "ok",
    mode: connected ? "postgres" : "fallback",
    database: connected ? "connected" : "paused_or_unreachable",
    ...(connected ? {} : { databaseNote: getLastDbError() }),
    onlineUsers: getOnlineVisitorCount(),
    fallbackCache: fallbackStore.getStats(),
  });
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

// Start HTTP server even if Supabase/PostgreSQL is paused, then monitor for recovery
const startServer = async () => {
  const connected = await tryConnectDb();

  if (!connected) {
    console.warn(
      `Starting in FALLBACK mode (database unreachable: ${getLastDbError()}). ` +
        "Serving and persisting data via local JSON cache until PostgreSQL recovers."
    );
  }

  server.listen(env.port, () => {
    console.log(
      `JokeBox API running on port ${env.port} (${env.nodeEnv}) [mode=${
        connected ? "postgres" : "fallback"
      }]`
    );
  });

  startDbReconnectMonitor(60000);
};

startServer();
