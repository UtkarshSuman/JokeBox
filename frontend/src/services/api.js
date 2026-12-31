/**
 * Centralized Axios API client and typed service helpers for JokeBox.
 * Handles JWT bearer attachment, consistent error normalization, payload mapping,
 * and automatic session cleanup when a protected endpoint returns 401.
 */
import axios from "axios";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";

const api = axios.create({
  baseURL: API_URL,
  headers: {
    "Content-Type": "application/json",
  },
});

// Optional callback registered by AuthContext to keep React state synced on 401
let onUnauthorized = null;
export const registerUnauthorizedHandler = (handler) => {
  onUnauthorized = handler;
};

// Track backend data source (`postgres` | `fallback`) via X-Data-Source header
let currentDataSource = "postgres";
const dataSourceListeners = new Set();

export const getDataSource = () => currentDataSource;
export const subscribeDataSource = (listener) => {
  dataSourceListeners.add(listener);
  return () => dataSourceListeners.delete(listener);
};

const updateDataSource = (source) => {
  if (!source || source === currentDataSource) return;
  currentDataSource = source;
  dataSourceListeners.forEach((fn) => fn(source));
};

const JOKES_CACHE_KEY = "jokebox_cached_jokes";

const saveCachedJokes = (jokes) => {
  try {
    if (Array.isArray(jokes) && jokes.length > 0) {
      localStorage.setItem(JOKES_CACHE_KEY, JSON.stringify(jokes.slice(0, 30)));
    }
  } catch {
    // Ignore storage quota errors
  }
};

const loadCachedJokes = () => {
  try {
    const raw = localStorage.getItem(JOKES_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : null;
  } catch {
    return null;
  }
};

api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem("token");
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

api.interceptors.response.use(
  (response) => {
    const source = response.headers?.["x-data-source"];
    if (source) updateDataSource(source);
    return response;
  },
  (error) => {
    const isAuthRoute = error.config?.url?.includes("/api/auth");

    if (error.response?.status === 401 && !isAuthRoute) {
      clearStoredSession();
      onUnauthorized?.();
    }

    const message =
      error.response?.data?.message || error.message || "An unexpected error occurred";
    return Promise.reject(new Error(message));
  }
);

export const clearStoredSession = () => {
  localStorage.removeItem("token");
  localStorage.removeItem("username");
  localStorage.removeItem("name");
  localStorage.removeItem("role");
  localStorage.removeItem("userId");
};

export const normalizeJoke = (j) => ({
  id: Number(j.id),
  content: j.content ?? "",
  likes: Number(j.likes) || 0,
  comments_count: Number.isFinite(Number(j.comments_count))
    ? Number(j.comments_count)
    : 0,
  author_id: j.author_id !== undefined ? Number(j.author_id) : null,
  author_name: j.author_name ?? "Anonymous",
  created_at: j.created_at ?? new Date().toISOString(),
  ...(typeof j.liked === "boolean" ? { liked: j.liked } : {}),
});

export const normalizeComment = (c) => ({
  id: Number(c.id),
  joke_id: c.joke_id !== undefined ? Number(c.joke_id) : undefined,
  user_id: c.user_id !== undefined ? Number(c.user_id) : undefined,
  comment: c.comment ?? "",
  username: c.username ?? "Anonymous",
  created_at: c.created_at ?? new Date().toISOString(),
});

// ================= PRESENCE =================

export const getOnlineUsers = async () => {
  const { data } = await api.get("/api/online-users");
  return Number(data.count) || 0;
};

// ================= AUTH =================

export const loginUser = async (email, password) => {
  const { data } = await api.post("/api/auth/login", { email, password });

  localStorage.setItem("token", data.token);
  localStorage.setItem("username", data.email);
  localStorage.setItem("name", data.name);
  localStorage.setItem("role", data.role);
  localStorage.setItem("userId", String(data.id));

  return data;
};

export const loginDemoUser = async () => {
  const { data } = await api.post("/api/auth/demo");

  localStorage.setItem("token", data.token);
  localStorage.setItem("username", data.email);
  localStorage.setItem("name", data.name);
  localStorage.setItem("role", data.role);
  localStorage.setItem("userId", String(data.id));

  return data;
};

export const registerUser = async (userData) => {
  const { data } = await api.post("/api/auth/register", userData);
  return data;
};

export const getCurrentUser = async () => {
  const { data } = await api.get("/api/auth/me");
  return data.user;
};

// ================= JOKES =================

export const getAllJokes = async (cursor = null, limit = 10) => {
  const params = new URLSearchParams({ limit: String(limit) });
  if (cursor?.created_at && cursor?.id) {
    params.set("cursorCreatedAt", cursor.created_at);
    params.set("cursorId", String(cursor.id));
  }

  try {
    const { data } = await api.get(`/api/jokes?${params.toString()}`);
    const jokes = Array.isArray(data.jokes) ? data.jokes.map(normalizeJoke) : [];

    // Keep a browser-level backup cache of the first page
    if (!cursor && jokes.length > 0) {
      saveCachedJokes(jokes);
    }

    return {
      jokes,
      hasMore: Boolean(data.hasMore),
      nextCursor: data.nextCursor ?? null,
    };
  } catch (err) {
    if (!cursor) {
      const cached = loadCachedJokes();
      if (cached) {
        updateDataSource("fallback");
        return { jokes: cached, hasMore: false, nextCursor: null };
      }
    }
    throw err;
  }
};

export const getTrendingJokes = async () => {
  const { data } = await api.get("/api/jokes/trending");
  return Array.isArray(data) ? data.map(normalizeJoke) : [];
};

export const getRandomJoke = async () => {
  const { data } = await api.get("/api/jokes/random");
  return normalizeJoke(data);
};

export const getJokeById = async (id) => {
  const { data } = await api.get(`/api/jokes/${id}`);
  return normalizeJoke(data);
};

export const addJoke = async (content) => {
  const { data } = await api.post("/api/jokes", { content });
  return normalizeJoke(data);
};

export const updateJoke = async (id, content) => {
  const { data } = await api.put(`/api/jokes/${id}`, { content });
  return normalizeJoke(data);
};

export const deleteJoke = async (id) => {
  const { data } = await api.delete(`/api/jokes/${id}`);
  return data;
};

export const likeJoke = async (id) => {
  const { data } = await api.post(`/api/jokes/${id}/like`);
  return normalizeJoke(data);
};

// ================= COMMENTS =================

export const getCommentsByJoke = async (jokeId) => {
  const { data } = await api.get(`/api/jokes/${jokeId}/comments`);
  return Array.isArray(data) ? data.map(normalizeComment) : [];
};

export const addComment = async (jokeId, comment) => {
  const { data } = await api.post(`/api/jokes/${jokeId}/comments`, { comment });
  return normalizeComment(data);
};

// ================= NOTIFICATIONS =================

export const getNotifications = async () => {
  const { data } = await api.get("/api/notifications");
  return Array.isArray(data) ? data : [];
};

export const getNotificationCount = async () => {
  const { data } = await api.get("/api/notifications/count");
  return Number(data.count) || 0;
};

export const markNotificationRead = async (id) => {
  await api.put(`/api/notifications/${id}/read`);
};

export const markAllNotificationsRead = async () => {
  await api.put("/api/notifications/read-all");
};

export const deleteNotification = async (id) => {
  await api.delete(`/api/notifications/${id}`);
};

export default api;
