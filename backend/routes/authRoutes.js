/**
 * Authentication route definitions (`/api/auth`).
 * Applies a stricter rate limiter to login and registration endpoints.
 */
import express from "express";
import { register, login, getCurrentUser } from "../controllers/authController.js";
import protect from "../middleware/authMiddleware.js";
import { authLimiter } from "../middleware/rateLimiter.js";

const router = express.Router();

router.post("/register", authLimiter, register);
router.post("/login", authLimiter, login);
router.get("/me", protect, getCurrentUser);

export default router;
