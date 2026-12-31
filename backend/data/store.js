/**
 * Persistent JSON fallback data store and read-through cache for JokeBox.
 * Keeps the full app operational (reads, writes, auth, likes, comments, notifications)
 * when the primary PostgreSQL/Supabase database is paused or temporarily unreachable.
 *
 * Snapshots are persisted to `backend/data/fallback-store.json` and seeded with
 * starter jokes on first run so visitors always see meaningful content.
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const STORE_FILE = path.join(__dirname, "fallback-store.json");

const createSeedData = () => {
  const now = Date.now();
  const iso = (minutesAgo) => new Date(now - minutesAgo * 60 * 1000).toISOString();

  return {
    meta: {
      lastSyncedAt: null,
      source: "seed",
      counters: {
        users: 2,
        jokes: 6,
        comments: 3,
        likes: 0,
        notifications: 0,
      },
    },
    users: [
      {
        id: 1,
        name: "JokeBox Bot",
        email: "bot@jokebox.local",
        password: null,
        role: "user",
        created_at: iso(1440),
      },
    ],
    jokes: [
      {
        id: 1,
        content: "Why do programmers prefer dark mode? Because light attracts bugs.",
        author_id: 1,
        author_name: "JokeBox Bot",
        likes: 12,
        created_at: iso(420),
      },
      {
        id: 2,
        content: "I told my database a joke about JOINs, but it couldn't find any match.",
        author_id: 1,
        author_name: "JokeBox Bot",
        likes: 9,
        created_at: iso(300),
      },
      {
        id: 3,
        content: "There are 10 kinds of people in the world: those who understand binary and those who don't.",
        author_id: 1,
        author_name: "JokeBox Bot",
        likes: 15,
        created_at: iso(240),
      },
      {
        id: 4,
        content: "My SQL query walked into a bar, saw two tables, and asked: 'Can I join you?'",
        author_id: 1,
        author_name: "JokeBox Bot",
        likes: 7,
        created_at: iso(180),
      },
      {
        id: 5,
        content: "Why did the developer go broke? Because he used up all his cache.",
        author_id: 1,
        author_name: "JokeBox Bot",
        likes: 18,
        created_at: iso(90),
      },
      {
        id: 6,
        content: "I tried to catch some fog earlier. I mist.",
        author_id: 1,
        author_name: "JokeBox Bot",
        likes: 6,
        created_at: iso(30),
      },
    ],
    comments: [
      {
        id: 1,
        joke_id: 5,
        user_id: 1,
        username: "JokeBox Bot",
        comment: "Classic caching humor — especially fitting right now!",
        created_at: iso(60),
      },
      {
        id: 2,
        joke_id: 1,
        user_id: 1,
        username: "JokeBox Bot",
        comment: "Dark mode saves eyes and prevents production bugs.",
        created_at: iso(200),
      },
      {
        id: 3,
        joke_id: 3,
        user_id: 1,
        username: "JokeBox Bot",
        comment: "01101100 01101111 01101100",
        created_at: iso(120),
      },
    ],
    likes: [], // { user_id, joke_id }
    notifications: [],
  };
};

let state = null;

const ensureLoaded = () => {
  if (state) return state;

  try {
    if (fs.existsSync(STORE_FILE)) {
      const raw = fs.readFileSync(STORE_FILE, "utf8");
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.jokes) && parsed.meta?.counters) {
        state = parsed;
        return state;
      }
    }
  } catch (err) {
    console.warn("Could not read fallback store, initializing seed data:", err.message);
  }

  state = createSeedData();
  persist();
  return state;
};

const persist = () => {
  try {
    fs.mkdirSync(path.dirname(STORE_FILE), { recursive: true });
    const tmpFile = `${STORE_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2), "utf8");
    fs.renameSync(tmpFile, STORE_FILE);
  } catch (err) {
    console.warn("Failed to persist fallback store:", err.message);
  }
};

const enrichJoke = (joke) => {
  const s = ensureLoaded();
  const commentsCount = s.comments.filter((c) => Number(c.joke_id) === Number(joke.id)).length;
  return {
    id: Number(joke.id),
    content: joke.content,
    created_at: joke.created_at,
    likes: Number(joke.likes) || 0,
    author_id: Number(joke.author_id),
    author_name: joke.author_name || "Anonymous",
    comments_count: commentsCount,
  };
};

const nextId = (key) => {
  const s = ensureLoaded();
  const current = Number(s.meta.counters[key]) || 0;
  const maxExisting = (s[key] || []).reduce(
    (max, item) => Math.max(max, Number(item.id) || 0),
    0
  );
  const next = Math.max(current, maxExisting) + 1;
  s.meta.counters[key] = next;
  return next;
};

const sortJokesDesc = (jokes) =>
  [...jokes].sort((a, b) => {
    const timeDiff = new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    return timeDiff !== 0 ? timeDiff : Number(b.id) - Number(a.id);
  });

export const fallbackStore = {
  getStats() {
    const s = ensureLoaded();
    return {
      source: s.meta.source,
      lastSyncedAt: s.meta.lastSyncedAt,
      users: s.users.length,
      jokes: s.jokes.length,
      comments: s.comments.length,
    };
  },

  /**
   * Refreshes the fallback snapshot from live PostgreSQL rows.
   * Preserves local password hashes only when needed (no sensitive secrets leaked to clients).
   */
  syncFromRows({ jokes = [], comments = [], users = [] }) {
    const s = ensureLoaded();

    if (Array.isArray(jokes) && jokes.length > 0) {
      s.jokes = jokes.map((j) => ({
        id: Number(j.id),
        content: j.content,
        author_id: Number(j.author_id),
        author_name: j.author_name || "Anonymous",
        likes: Number(j.likes) || 0,
        created_at: new Date(j.created_at).toISOString(),
      }));
    }

    if (Array.isArray(comments)) {
      s.comments = comments.map((c) => ({
        id: Number(c.id),
        joke_id: Number(c.joke_id),
        user_id: Number(c.user_id),
        username: c.username || "Anonymous",
        comment: c.comment,
        created_at: new Date(c.created_at).toISOString(),
      }));
    }

    if (Array.isArray(users)) {
      for (const u of users) {
        const existing = s.users.find((item) => Number(item.id) === Number(u.id));
        if (existing) {
          existing.name = u.name;
          existing.email = u.email;
          existing.role = u.role;
          if (u.password) existing.password = u.password;
        } else {
          s.users.push({
            id: Number(u.id),
            name: u.name,
            email: u.email,
            password: u.password || null,
            role: u.role || "user",
            created_at: u.created_at
              ? new Date(u.created_at).toISOString()
              : new Date().toISOString(),
          });
        }
      }
    }

    s.meta.lastSyncedAt = new Date().toISOString();
    s.meta.source = "postgres-snapshot";
    persist();
  },

  // ---------- USERS ----------
  findUserByEmail(email) {
    const s = ensureLoaded();
    const normalized = String(email || "").trim().toLowerCase();
    return s.users.find((u) => String(u.email).toLowerCase() === normalized) || null;
  },

  findUserById(id) {
    const s = ensureLoaded();
    const user = s.users.find((u) => Number(u.id) === Number(id));
    if (!user) return null;
    return { id: Number(user.id), name: user.name, email: user.email, role: user.role };
  },

  createUser({ name, email, password, role = "user" }) {
    const s = ensureLoaded();
    const user = {
      id: nextId("users"),
      name,
      email: email.toLowerCase(),
      password,
      role,
      created_at: new Date().toISOString(),
    };
    s.users.push(user);
    persist();
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      created_at: user.created_at,
    };
  },

  // ---------- JOKES ----------
  getAllJokes({ limit = 10, cursorCreatedAt = null, cursorId = null }) {
    const s = ensureLoaded();
    let ordered = sortJokesDesc(s.jokes);

    if (cursorCreatedAt && !Number.isNaN(new Date(cursorCreatedAt).getTime()) && cursorId) {
      const cursorTime = new Date(cursorCreatedAt).getTime();
      ordered = ordered.filter((j) => {
        const t = new Date(j.created_at).getTime();
        return t < cursorTime || (t === cursorTime && Number(j.id) < Number(cursorId));
      });
    }

    const hasMore = ordered.length > limit;
    const slice = hasMore ? ordered.slice(0, limit) : ordered;
    const jokes = slice.map(enrichJoke);
    const last = jokes[jokes.length - 1];

    return {
      jokes,
      hasMore,
      nextCursor: hasMore && last ? { created_at: last.created_at, id: last.id } : null,
    };
  },

  getTrendingJokes() {
    const s = ensureLoaded();
    const now = Date.now();
    return s.jokes
      .map((j) => {
        const enriched = enrichJoke(j);
        const ageHours = Math.max((now - new Date(j.created_at).getTime()) / 3600000, 0);
        const score = (enriched.likes * 2 + enriched.comments_count * 3) / (ageHours + 2);
        return { ...enriched, score };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 20);
  },

  getRandomJoke() {
    const s = ensureLoaded();
    if (s.jokes.length === 0) return null;
    const idx = Math.floor(Math.random() * s.jokes.length);
    return enrichJoke(s.jokes[idx]);
  },

  getJokeById(id) {
    const s = ensureLoaded();
    const found = s.jokes.find((j) => Number(j.id) === Number(id));
    return found ? enrichJoke(found) : null;
  },

  createJoke({ content, author_id, author_name }) {
    const s = ensureLoaded();
    const joke = {
      id: nextId("jokes"),
      content,
      author_id: Number(author_id),
      author_name: author_name || "Anonymous",
      likes: 0,
      created_at: new Date().toISOString(),
    };
    s.jokes.unshift(joke);
    persist();
    return enrichJoke(joke);
  },

  updateJoke(id, content) {
    const s = ensureLoaded();
    const joke = s.jokes.find((j) => Number(j.id) === Number(id));
    if (!joke) return null;
    joke.content = content;
    persist();
    return enrichJoke(joke);
  },

  deleteJoke(id) {
    const s = ensureLoaded();
    const idx = s.jokes.findIndex((j) => Number(j.id) === Number(id));
    if (idx === -1) return false;

    s.jokes.splice(idx, 1);
    s.comments = s.comments.filter((c) => Number(c.joke_id) !== Number(id));
    s.likes = s.likes.filter((l) => Number(l.joke_id) !== Number(id));
    s.notifications = s.notifications.filter((n) => Number(n.joke_id) !== Number(id));
    persist();
    return true;
  },

  toggleLike(jokeId, userId) {
    const s = ensureLoaded();
    const joke = s.jokes.find((j) => Number(j.id) === Number(jokeId));
    if (!joke) return null;

    const existingIdx = s.likes.findIndex(
      (l) => Number(l.joke_id) === Number(jokeId) && Number(l.user_id) === Number(userId)
    );

    let action = "liked";
    if (existingIdx !== -1) {
      s.likes.splice(existingIdx, 1);
      joke.likes = Math.max((Number(joke.likes) || 0) - 1, 0);
      action = "unliked";
    } else {
      s.likes.push({ joke_id: Number(jokeId), user_id: Number(userId) });
      joke.likes = (Number(joke.likes) || 0) + 1;
    }

    persist();
    return {
      action,
      joke: { ...enrichJoke(joke), liked: action === "liked" },
    };
  },

  // ---------- COMMENTS ----------
  getCommentsByJoke(jokeId) {
    const s = ensureLoaded();
    return s.comments
      .filter((c) => Number(c.joke_id) === Number(jokeId))
      .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
  },

  createComment({ joke_id, user_id, username, comment }) {
    const s = ensureLoaded();
    const saved = {
      id: nextId("comments"),
      joke_id: Number(joke_id),
      user_id: Number(user_id),
      username: username || "Anonymous",
      comment,
      created_at: new Date().toISOString(),
    };
    s.comments.push(saved);
    persist();
    return saved;
  },

  // ---------- NOTIFICATIONS ----------
  createNotification({ user_id, type, message, joke_id }) {
    const s = ensureLoaded();
    const notif = {
      id: nextId("notifications"),
      user_id: Number(user_id),
      type,
      message,
      joke_id: joke_id ? Number(joke_id) : null,
      is_read: false,
      created_at: new Date().toISOString(),
    };
    s.notifications.unshift(notif);
    persist();
    return notif;
  },

  getNotifications(userId) {
    const s = ensureLoaded();
    return s.notifications
      .filter((n) => Number(n.user_id) === Number(userId))
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
      .slice(0, 50);
  },

  getUnreadCount(userId) {
    const s = ensureLoaded();
    return s.notifications.filter(
      (n) => Number(n.user_id) === Number(userId) && !n.is_read
    ).length;
  },

  markAllRead(userId) {
    const s = ensureLoaded();
    for (const n of s.notifications) {
      if (Number(n.user_id) === Number(userId)) n.is_read = true;
    }
    persist();
  },

  markOneRead(id, userId) {
    const s = ensureLoaded();
    const n = s.notifications.find(
      (item) => Number(item.id) === Number(id) && Number(item.user_id) === Number(userId)
    );
    if (!n) return false;
    n.is_read = true;
    persist();
    return true;
  },

  deleteNotification(id, userId) {
    const s = ensureLoaded();
    const idx = s.notifications.findIndex(
      (item) => Number(item.id) === Number(id) && Number(item.user_id) === Number(userId)
    );
    if (idx === -1) return false;
    s.notifications.splice(idx, 1);
    persist();
    return true;
  },
};
