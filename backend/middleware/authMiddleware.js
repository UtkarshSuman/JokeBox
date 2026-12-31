/**
 * JWT authentication and role-based authorization middleware.
 * `protect` verifies the Bearer token and attaches the user record to `req.user`.
 * `requireAdmin` restricts routes to users with the `admin` role.
 */
import jwt from "jsonwebtoken";
import pool from "../config/db.js";
import { env } from "../config/env.js";

const protect = async (req, res, next) => {
  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith("Bearer ") ? authHeader.split(" ")[1] : null;

  if (!token) {
    return res.status(401).json({ message: "Authentication required" });
  }

  try {
    const decoded = jwt.verify(token, env.jwtSecret);

    const result = await pool.query(
      "SELECT id, name, email, role FROM users WHERE id = $1",
      [decoded.id]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ message: "User account no longer exists" });
    }

    req.user = result.rows[0];
    return next();
  } catch {
    return res.status(401).json({ message: "Invalid or expired token" });
  }
};

export const requireAdmin = (req, res, next) => {
  if (!req.user || req.user.role !== "admin") {
    return res.status(403).json({ message: "Admin access required" });
  }
  return next();
};

export default protect;
