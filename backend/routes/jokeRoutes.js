/**
 * Joke and comment route definitions (`/api/jokes`).
 * Public read endpoints allow guest browsing; write actions require JWT authentication.
 */
import express from "express";
import protect from "../middleware/authMiddleware.js";
import {
  getAllJokes,
  getRandomJoke,
  getTrendingJokes,
  getJokeById,
  createJoke,
  updateJoke,
  deleteJoke,
  toggleLike,
} from "../controllers/jokeController.js";
import { getCommentsByJoke, createComment } from "../controllers/commentController.js";

const router = express.Router();

// Static routes must precede `/:id` so Express matches them properly
router.get("/", getAllJokes);
router.get("/random", getRandomJoke);
router.get("/trending", getTrendingJokes);
router.get("/:id", getJokeById);

router.post("/", protect, createJoke);
router.put("/:id", protect, updateJoke);
router.delete("/:id", protect, deleteJoke);
router.post("/:id/like", protect, toggleLike);

router.get("/:id/comments", getCommentsByJoke);
router.post("/:id/comments", protect, createComment);

export default router;
