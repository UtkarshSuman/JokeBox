/**
 * Centralized 404 and error-handling middleware for the Express server.
 * Ensures every error returns structured JSON without leaking stack traces in production.
 */
import { env } from "../config/env.js";

export const notFound = (req, res) => {
  res.status(404).json({ message: `Route not found: ${req.method} ${req.originalUrl}` });
};

export const errorHandler = (err, req, res, _next) => {
  const statusCode = err.statusCode || (err.code === "22P02" ? 400 : 500);
  const message =
    err.statusCode
      ? err.message
      : err.code === "23505"
      ? "Resource already exists"
      : err.code === "22P02"
      ? "Invalid input format"
      : "Internal server error";

  if (statusCode >= 500) {
    console.error(`[${req.method} ${req.originalUrl}]`, err);
  }

  res.status(statusCode).json({
    message,
    ...(env.nodeEnv !== "production" && statusCode >= 500 ? { detail: err.message } : {}),
  });
};
