/**
 * Authentication controller handling user registration, login, and session profile.
 * Enforces input validation, bcrypt password hashing, and least-privilege role assignment.
 */
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import pool from "../config/db.js";
import { env } from "../config/env.js";
import { AppError, asyncHandler } from "../utils/asyncHandler.js";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const signToken = (userId) =>
  jwt.sign({ id: userId }, env.jwtSecret, { expiresIn: env.jwtExpiresIn });

export const register = asyncHandler(async (req, res) => {
  const name = req.body.name?.trim();
  const email = req.body.email?.trim().toLowerCase();
  const password = req.body.password;

  if (!name || name.length < 2) {
    throw new AppError("Name must be at least 2 characters long", 400);
  }
  if (!email || !EMAIL_REGEX.test(email)) {
    throw new AppError("Please provide a valid email address", 400);
  }
  if (!password || password.length < 6) {
    throw new AppError("Password must be at least 6 characters long", 400);
  }

  const existingUser = await pool.query("SELECT id FROM users WHERE email = $1", [email]);
  if (existingUser.rows.length > 0) {
    throw new AppError("An account with this email already exists", 409);
  }

  const hashedPassword = await bcrypt.hash(password, 10);

  // Public registration always creates standard users to prevent privilege escalation.
  const result = await pool.query(
    `INSERT INTO users (name, email, password, role)
     VALUES ($1, $2, $3, 'user')
     RETURNING id, name, email, role, created_at`,
    [name, email, hashedPassword]
  );

  res.status(201).json({
    message: "Registered successfully",
    user: result.rows[0],
  });
});

export const login = asyncHandler(async (req, res) => {
  const email = req.body.email?.trim().toLowerCase();
  const password = req.body.password;

  if (!email || !password) {
    throw new AppError("Email and password are required", 400);
  }

  const result = await pool.query("SELECT * FROM users WHERE email = $1", [email]);
  const user = result.rows[0];

  if (!user) {
    throw new AppError("Invalid email or password", 401);
  }

  const isMatch = await bcrypt.compare(password, user.password);
  if (!isMatch) {
    throw new AppError("Invalid email or password", 401);
  }

  const token = signToken(user.id);

  res.json({
    token,
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
  });
});

export const getCurrentUser = asyncHandler(async (req, res) => {
  res.json({ user: req.user });
});
