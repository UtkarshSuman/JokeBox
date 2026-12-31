/**
 * Notification route definitions (`/api/notifications`).
 * All routes require an authenticated user.
 */
import express from "express";
import protect from "../middleware/authMiddleware.js";
import {
  getNotifications,
  getUnreadCount,
  markAllRead,
  markOneRead,
  deleteNotification,
} from "../controllers/notificationController.js";

const router = express.Router();

router.use(protect);

router.get("/", getNotifications);
router.get("/count", getUnreadCount);
router.put("/read-all", markAllRead);
router.put("/:id/read", markOneRead);
router.delete("/:id", deleteNotification);

export default router;
