/**
 * Joke controller handling CRUD operations, cursor-based pagination, trending ranking,
 * random retrieval, and transactional like/unlike toggling with Socket.IO broadcasts.
 */
import pool from "../config/db.js";
import { AppError, asyncHandler } from "../utils/asyncHandler.js";

const BASE_JOKE_SELECT = `
  SELECT
    j.id,
    j.content,
    j.created_at,
    j.likes,
    j.author_id,
    u.name AS author_name,
    (
      SELECT COUNT(*)
      FROM comments c
      WHERE c.joke_id = j.id
    )::int AS comments_count
  FROM jokes j
  JOIN users u ON j.author_id = u.id
`;

const parseJokeId = (rawId) => {
  const id = Number(rawId);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError("Invalid joke ID", 400);
  }
  return id;
};

const fetchFullJokeById = async (clientOrPool, jokeId) => {
  const result = await clientOrPool.query(`${BASE_JOKE_SELECT} WHERE j.id = $1`, [jokeId]);
  return result.rows[0] || null;
};

const emitUnreadNotificationCount = async (io, userId) => {
  const countRes = await pool.query(
    "SELECT COUNT(*)::int AS count FROM notifications WHERE user_id = $1 AND is_read = FALSE",
    [userId]
  );
  io.to(`user_${userId}`).emit("notificationCount", {
    count: countRes.rows[0].count,
  });
};

export const getAllJokes = asyncHandler(async (req, res) => {
  const rawLimit = Number(req.query.limit);
  const limit = Number.isInteger(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 50) : 10;

  const cursorCreatedAt = req.query.cursorCreatedAt;
  const cursorId = Number(req.query.cursorId);

  const values = [];
  let whereClause = "";

  if (
    cursorCreatedAt &&
    !Number.isNaN(new Date(cursorCreatedAt).getTime()) &&
    Number.isInteger(cursorId) &&
    cursorId > 0
  ) {
    values.push(cursorCreatedAt, cursorId);
    whereClause = "WHERE (j.created_at, j.id) < ($1, $2)";
  }

  values.push(limit + 1);

  const result = await pool.query(
    `
      ${BASE_JOKE_SELECT}
      ${whereClause}
      ORDER BY j.created_at DESC, j.id DESC
      LIMIT $${values.length}
    `,
    values
  );

  const hasMore = result.rows.length > limit;
  const jokes = hasMore ? result.rows.slice(0, limit) : result.rows;
  const lastJoke = jokes[jokes.length - 1];

  res.json({
    jokes,
    hasMore,
    nextCursor: hasMore && lastJoke ? { created_at: lastJoke.created_at, id: lastJoke.id } : null,
  });
});

export const getRandomJoke = asyncHandler(async (_req, res) => {
  const result = await pool.query(`${BASE_JOKE_SELECT} ORDER BY RANDOM() LIMIT 1`);

  if (result.rows.length === 0) {
    throw new AppError("No jokes found", 404);
  }

  res.json(result.rows[0]);
});

export const getTrendingJokes = asyncHandler(async (_req, res) => {
  const result = await pool.query(`
    SELECT
      j.id,
      j.content,
      j.created_at,
      j.likes,
      j.author_id,
      u.name AS author_name,
      COUNT(c.id)::int AS comments_count,
      (j.likes * 2 + COUNT(c.id) * 3) /
        (EXTRACT(EPOCH FROM (NOW() - j.created_at)) / 3600 + 2) AS score
    FROM jokes j
    JOIN users u ON j.author_id = u.id
    LEFT JOIN comments c ON j.id = c.joke_id
    GROUP BY j.id, u.name
    ORDER BY score DESC, j.created_at DESC
    LIMIT 20
  `);

  res.json(result.rows);
});

export const getJokeById = asyncHandler(async (req, res) => {
  const jokeId = parseJokeId(req.params.id);
  const joke = await fetchFullJokeById(pool, jokeId);

  if (!joke) {
    throw new AppError("Joke not found", 404);
  }

  res.json(joke);
});

export const createJoke = asyncHandler(async (req, res) => {
  const content = req.body.content?.trim();

  if (!content) {
    throw new AppError("Joke content is required", 400);
  }
  if (content.length > 1000) {
    throw new AppError("Joke content must be under 1000 characters", 400);
  }

  const inserted = await pool.query(
    "INSERT INTO jokes (content, author_id) VALUES ($1, $2) RETURNING id",
    [content, req.user.id]
  );

  const joke = await fetchFullJokeById(pool, inserted.rows[0].id);

  const io = req.app.get("io");
  io?.emit("jokeCreated", joke);

  res.status(201).json(joke);
});

export const updateJoke = asyncHandler(async (req, res) => {
  const jokeId = parseJokeId(req.params.id);
  const content = req.body.content?.trim();

  if (!content) {
    throw new AppError("Joke content cannot be empty", 400);
  }
  if (content.length > 1000) {
    throw new AppError("Joke content must be under 1000 characters", 400);
  }

  const existing = await pool.query("SELECT author_id FROM jokes WHERE id = $1", [jokeId]);
  if (existing.rows.length === 0) {
    throw new AppError("Joke not found", 404);
  }

  const isAuthor = Number(existing.rows[0].author_id) === Number(req.user.id);
  const isAdmin = req.user.role === "admin";

  if (!isAuthor && !isAdmin) {
    throw new AppError("Only the author or an admin can edit this joke", 403);
  }

  await pool.query("UPDATE jokes SET content = $1 WHERE id = $2", [content, jokeId]);
  const updatedJoke = await fetchFullJokeById(pool, jokeId);

  const io = req.app.get("io");
  io?.emit("jokeUpdated", updatedJoke);

  res.json(updatedJoke);
});

export const deleteJoke = asyncHandler(async (req, res) => {
  const jokeId = parseJokeId(req.params.id);

  const existing = await pool.query("SELECT author_id FROM jokes WHERE id = $1", [jokeId]);
  if (existing.rows.length === 0) {
    throw new AppError("Joke not found", 404);
  }

  const isAuthor = Number(existing.rows[0].author_id) === Number(req.user.id);
  const isAdmin = req.user.role === "admin";

  if (!isAuthor && !isAdmin) {
    throw new AppError("Only the author or an admin can delete this joke", 403);
  }

  await pool.query("DELETE FROM jokes WHERE id = $1", [jokeId]);

  const io = req.app.get("io");
  io?.emit("jokeDeleted", { jokeId });

  res.json({ message: "Joke deleted successfully", id: jokeId });
});

export const toggleLike = asyncHandler(async (req, res) => {
  const jokeId = parseJokeId(req.params.id);
  const userId = req.user.id;
  const client = await pool.connect();

  let action = "liked";
  let updatedJoke = null;

  try {
    await client.query("BEGIN");

    const jokeCheck = await client.query("SELECT author_id FROM jokes WHERE id = $1 FOR UPDATE", [
      jokeId,
    ]);
    if (jokeCheck.rows.length === 0) {
      throw new AppError("Joke not found", 404);
    }

    const deletedLike = await client.query(
      "DELETE FROM likes WHERE user_id = $1 AND joke_id = $2 RETURNING id",
      [userId, jokeId]
    );

    if (deletedLike.rows.length > 0) {
      action = "unliked";
      await client.query("UPDATE jokes SET likes = GREATEST(likes - 1, 0) WHERE id = $1", [jokeId]);
    } else {
      await client.query("INSERT INTO likes (user_id, joke_id) VALUES ($1, $2)", [userId, jokeId]);
      await client.query("UPDATE jokes SET likes = likes + 1 WHERE id = $1", [jokeId]);
    }

    updatedJoke = await fetchFullJokeById(client, jokeId);
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  const io = req.app.get("io");
  io?.emit("likeUpdated", {
    jokeId,
    likes: updatedJoke.likes,
  });

  // Persist and push real-time notification only on new likes from other users
  if (action === "liked" && Number(updatedJoke.author_id) !== Number(userId)) {
    const notifResult = await pool.query(
      `INSERT INTO notifications (user_id, type, message, joke_id)
       VALUES ($1, 'LIKE', $2, $3)
       RETURNING *`,
      [updatedJoke.author_id, `${req.user.name} liked your joke ❤️`, jokeId]
    );

    io?.to(`user_${updatedJoke.author_id}`).emit("notification", notifResult.rows[0]);
    await emitUnreadNotificationCount(io, updatedJoke.author_id);
  }

  res.json({ ...updatedJoke, liked: action === "liked" });
});
