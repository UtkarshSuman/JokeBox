/**
 * JWT authentication and role-based authorization middleware.
 * `protect` verifies the Bearer token and loads the user from PostgreSQL,
 * seamlessly falling back to the cached JSON store when the DB is paused.
 */
import jwt from "jsonwebtoken";
import pool, { isDbAvailable, isDbConnectionError, markDbDown } from "../config/db.js";
import { fallbackStore } from "../data/store.js";
import { env } from "../config/env.js";

const protect = async (req, res, next) => {
  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith("Bearer ") ? authHeader.split(" ")[1] : null;

  if (!token) {
    return res.status(401).json({ message: "Authentication required" });
  }

  let decoded;
  try {
    decoded = jwt.verify(token, env.jwtSecret);
  } catch {
    return res.status(401).json({ message: "Invalid or expired token" });
  }

  if (isDbAvailable()) {
    try {
      const result = await pool.query(
        "SELECT id, name, email, role FROM users WHERE id = $1",
        [decoded.id]
      );

      if (result.rows.length === 0) {
        return res.status(401).json({ message: "User account no longer exists" });
      }

      req.user = result.rows[0];
      return next();
    } catch (err) {
      if (!isDbConnectionError(err)) {
        return res.status(500).json({ message: "Authentication error" });
      }
      markDbDown(err);
    }
  }

  // Fallback mode: check local cache or trust verified JWT claims for session continuity
  const cachedUser = fallbackStore.findUserById(decoded.id);
  if (cachedUser) {
    req.user = cachedUser;
    return next();
  }

  if (decoded.email && decoded.name) {
    req.user = {
      id: Number(decoded.id),
      name: decoded.name,
      email: decoded.email,
      role: decoded.role || "user",
    };
    return next();
  }

  return res.status(401).json({ message: "User session not found in cache; please log in again" });
};

export const requireAdmin = (req, res, next) => {
  if (!req.user || req.user.role !== "admin") {
    return res.status(403).json({ message: "Admin access required" });
  }
  return next();
};

export default protect;
