/**
 * Comment controller for retrieving and posting comments on jokes.
 * Responds immediately on creation and dispatches real-time socket updates,
 * in-app notifications, and Resend email alerts asynchronously.
 */
import pool from "../config/db.js";
import { sendCommentEmail } from "../utils/mailer.js";
import { AppError, asyncHandler } from "../utils/asyncHandler.js";

const parseJokeId = (rawId) => {
  const id = Number(rawId);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError("Invalid joke ID", 400);
  }
  return id;
};

export const getCommentsByJoke = asyncHandler(async (req, res) => {
  const jokeId = parseJokeId(req.params.id);

  const result = await pool.query(
    `SELECT c.id, c.joke_id, c.user_id, c.comment, c.created_at, u.name AS username
     FROM comments c
     JOIN users u ON c.user_id = u.id
     WHERE c.joke_id = $1
     ORDER BY c.created_at ASC, c.id ASC`,
    [jokeId]
  );

  res.json(result.rows);
});

export const createComment = asyncHandler(async (req, res) => {
  const jokeId = parseJokeId(req.params.id);
  const userId = req.user.id;
  const commentText = req.body.comment?.trim();

  if (!commentText) {
    throw new AppError("Comment cannot be empty", 400);
  }
  if (commentText.length > 500) {
    throw new AppError("Comment must be under 500 characters", 400);
  }

  const jokeResult = await pool.query(
    `SELECT j.id, j.content, j.author_id, u.name AS author_name, u.email AS author_email
     FROM jokes j
     JOIN users u ON j.author_id = u.id
     WHERE j.id = $1`,
    [jokeId]
  );

  if (jokeResult.rows.length === 0) {
    throw new AppError("Joke not found", 404);
  }

  const inserted = await pool.query(
    `INSERT INTO comments (joke_id, user_id, comment)
     VALUES ($1, $2, $3)
     RETURNING id`,
    [jokeId, userId, commentText]
  );

  const fullCommentResult = await pool.query(
    `SELECT c.id, c.joke_id, c.user_id, c.comment, c.created_at, u.name AS username
     FROM comments c
     JOIN users u ON c.user_id = u.id
     WHERE c.id = $1`,
    [inserted.rows[0].id]
  );

  const savedComment = fullCommentResult.rows[0];
  const jokeOwner = jokeResult.rows[0];

  // Respond immediately for low API latency
  res.status(201).json(savedComment);

  // Fire-and-forget async side effects (sockets, DB notification, email)
  const io = req.app.get("io");
  setImmediate(async () => {
    try {
      const countResult = await pool.query(
        "SELECT COUNT(*)::int AS count FROM comments WHERE joke_id = $1",
        [jokeId]
      );

      io?.emit("commentCountUpdated", {
        jokeId,
        commentsCount: countResult.rows[0].count,
      });

      io?.to(`joke_${jokeId}`).emit("newComment", {
        jokeId,
        comment: savedComment,
      });

      if (Number(jokeOwner.author_id) !== Number(userId)) {
        const preview =
          commentText.length > 60 ? `${commentText.slice(0, 60)}...` : commentText;

        const notifResult = await pool.query(
          `INSERT INTO notifications (user_id, type, message, joke_id)
           VALUES ($1, 'COMMENT', $2, $3)
           RETURNING *`,
          [jokeOwner.author_id, `${req.user.name} commented: "${preview}"`, jokeId]
        );

        io?.to(`user_${jokeOwner.author_id}`).emit("notification", notifResult.rows[0]);

        const unreadRes = await pool.query(
          "SELECT COUNT(*)::int AS count FROM notifications WHERE user_id = $1 AND is_read = FALSE",
          [jokeOwner.author_id]
        );

        io?.to(`user_${jokeOwner.author_id}`).emit("notificationCount", {
          count: unreadRes.rows[0].count,
        });

        await sendCommentEmail({
          to: jokeOwner.author_email,
          name: jokeOwner.author_name,
          commenterName: req.user.name,
          content: jokeOwner.content,
          comment: commentText,
        });
      }
    } catch (err) {
      console.error("Comment async side-effect error:", err.message);
    }
  });
});
