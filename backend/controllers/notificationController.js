/**
 * Notification controller for listing, counting, marking read, and deleting user notifications.
 * Every query is strictly scoped to the authenticated user and supports fallback JSON storage.
 */
import pool, { isDbAvailable, isDbConnectionError, markDbDown } from "../config/db.js";
import { fallbackStore } from "../data/store.js";
import { AppError, asyncHandler } from "../utils/asyncHandler.js";

const parseNotificationId = (rawId) => {
  const id = Number(rawId);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError("Invalid notification ID", 400);
  }
  return id;
};

export const getNotifications = asyncHandler(async (req, res) => {
  if (isDbAvailable()) {
    try {
      const result = await pool.query(
        `SELECT * FROM notifications
         WHERE user_id = $1
         ORDER BY created_at DESC
         LIMIT 50`,
        [req.user.id]
      );
      return res.json(result.rows);
    } catch (err) {
      if (!isDbConnectionError(err)) throw err;
      markDbDown(err);
    }
  }

  return res.json(fallbackStore.getNotifications(req.user.id));
});

export const getUnreadCount = asyncHandler(async (req, res) => {
  if (isDbAvailable()) {
    try {
      const result = await pool.query(
        `SELECT COUNT(*)::int AS count
         FROM notifications
         WHERE user_id = $1 AND is_read = FALSE`,
        [req.user.id]
      );
      return res.json({ count: result.rows[0].count });
    } catch (err) {
      if (!isDbConnectionError(err)) throw err;
      markDbDown(err);
    }
  }

  return res.json({ count: fallbackStore.getUnreadCount(req.user.id) });
});

export const markAllRead = asyncHandler(async (req, res) => {
  if (isDbAvailable()) {
    try {
      await pool.query(
        "UPDATE notifications SET is_read = TRUE WHERE user_id = $1 AND is_read = FALSE",
        [req.user.id]
      );
      return res.json({ success: true });
    } catch (err) {
      if (!isDbConnectionError(err)) throw err;
      markDbDown(err);
    }
  }

  fallbackStore.markAllRead(req.user.id);
  return res.json({ success: true });
});

export const markOneRead = asyncHandler(async (req, res) => {
  const notificationId = parseNotificationId(req.params.id);

  if (isDbAvailable()) {
    try {
      const result = await pool.query(
        `UPDATE notifications
         SET is_read = TRUE
         WHERE id = $1 AND user_id = $2
         RETURNING id`,
        [notificationId, req.user.id]
      );
      if (result.rows.length === 0) throw new AppError("Notification not found", 404);
      return res.json({ message: "Marked as read", id: notificationId });
    } catch (err) {
      if (err instanceof AppError || !isDbConnectionError(err)) throw err;
      markDbDown(err);
    }
  }

  const ok = fallbackStore.markOneRead(notificationId, req.user.id);
  if (!ok) throw new AppError("Notification not found", 404);
  return res.json({ message: "Marked as read", id: notificationId });
});

export const deleteNotification = asyncHandler(async (req, res) => {
  const notificationId = parseNotificationId(req.params.id);

  if (isDbAvailable()) {
    try {
      const result = await pool.query(
        "DELETE FROM notifications WHERE id = $1 AND user_id = $2 RETURNING id",
        [notificationId, req.user.id]
      );
      if (result.rows.length === 0) throw new AppError("Notification not found", 404);
      return res.json({ message: "Notification deleted", id: notificationId });
    } catch (err) {
      if (err instanceof AppError || !isDbConnectionError(err)) throw err;
      markDbDown(err);
    }
  }

  const ok = fallbackStore.deleteNotification(notificationId, req.user.id);
  if (!ok) throw new AppError("Notification not found", 404);
  return res.json({ message: "Notification deleted", id: notificationId });
});
