/**
 * Authentication controller handling user registration, login, and session profile.
 * Enforces input validation, bcrypt password hashing, least-privilege role assignment,
 * and automatic fallback to the local JSON store when PostgreSQL is paused.
 */
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import pool, { isDbAvailable, isDbConnectionError, markDbDown } from "../config/db.js";
import { fallbackStore } from "../data/store.js";
import { env } from "../config/env.js";
import { AppError, asyncHandler } from "../utils/asyncHandler.js";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const signToken = (user) =>
  jwt.sign(
    { id: user.id, name: user.name, email: user.email, role: user.role },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn }
  );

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

  const hashedPassword = await bcrypt.hash(password, 10);

  if (isDbAvailable()) {
    try {
      const existingUser = await pool.query("SELECT id FROM users WHERE email = $1", [email]);
      if (existingUser.rows.length > 0) {
        throw new AppError("An account with this email already exists", 409);
      }

      // Public registration always creates standard users to prevent privilege escalation.
      const result = await pool.query(
        `INSERT INTO users (name, email, password, role)
         VALUES ($1, $2, $3, 'user')
         RETURNING id, name, email, role, created_at`,
        [name, email, hashedPassword]
      );

      // Keep fallback store synced with newly registered user
      fallbackStore.syncFromRows({
        users: [{ ...result.rows[0], password: hashedPassword }],
      });

      return res.status(201).json({
        message: "Registered successfully",
        user: result.rows[0],
      });
    } catch (err) {
      if (err instanceof AppError || !isDbConnectionError(err)) throw err;
      markDbDown(err);
    }
  }

  // Fallback mode registration
  if (fallbackStore.findUserByEmail(email)) {
    throw new AppError("An account with this email already exists", 409);
  }

  const user = fallbackStore.createUser({
    name,
    email,
    password: hashedPassword,
    role: "user",
  });

  return res.status(201).json({
    message: "Registered successfully (cached mode)",
    user,
  });
});

export const login = asyncHandler(async (req, res) => {
  const email = req.body.email?.trim().toLowerCase();
  const password = req.body.password;

  if (!email || !password) {
    throw new AppError("Email and password are required", 400);
  }

  let user = null;

  if (isDbAvailable()) {
    try {
      const result = await pool.query("SELECT * FROM users WHERE email = $1", [email]);
      user = result.rows[0] || null;
      if (user) {
        fallbackStore.syncFromRows({ users: [user] });
      }
    } catch (err) {
      if (!isDbConnectionError(err)) throw err;
      markDbDown(err);
    }
  }

  if (!user && !isDbAvailable()) {
    user = fallbackStore.findUserByEmail(email);
  }

  if (!user || !user.password) {
    throw new AppError("Invalid email or password", 401);
  }

  const isMatch = await bcrypt.compare(password, user.password);
  if (!isMatch) {
    throw new AppError("Invalid email or password", 401);
  }

  const token = signToken(user);

  res.json({
    token,
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
  });
});

export const demoLogin = asyncHandler(async (_req, res) => {
  if (isDbAvailable()) {
    throw new AppError("Demo login is only available when running in cached mode", 403);
  }

  const demoEmail = "demo@jokebox.local";
  let user = fallbackStore.findUserByEmail(demoEmail);

  if (!user) {
    user = fallbackStore.createUser({
      name: "Demo Guest",
      email: demoEmail,
      password: null,
      role: "user",
    });
  }

  const token = signToken(user);

  res.json({
    token,
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    demo: true,
  });
});

export const getCurrentUser = asyncHandler(async (req, res) => {
  res.json({ user: req.user });
});
