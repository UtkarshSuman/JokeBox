/**
 * Socket.IO initialization and real-time presence management.
 * Tracks unique visitors and logged-in users across multiple tabs,
 * manages personal notification rooms (`user_<id>`) and joke comment rooms (`joke_<id>`).
 */
import { Server } from "socket.io";
import { env } from "../config/env.js";

const onlineUsers = new Map(); // userId -> active socket count
const visitors = new Map(); // visitorId -> active socket count

export const getOnlineVisitorCount = () => visitors.size;

const decrementCount = (map, key) => {
  if (!key) return;
  const current = map.get(key) || 0;
  if (current <= 1) {
    map.delete(key);
  } else {
    map.set(key, current - 1);
  }
};

export const initSocket = (httpServer) => {
  const io = new Server(httpServer, {
    cors: {
      origin: env.allowedOrigins,
      methods: ["GET", "POST"],
      credentials: true,
    },
  });

  io.on("connection", (socket) => {
    // Track unique browser visitor across multiple tabs
    socket.on("registerVisitor", (visitorId) => {
      if (!visitorId || typeof visitorId !== "string") return;

      if (socket.visitorId && socket.visitorId !== visitorId) {
        decrementCount(visitors, socket.visitorId);
      }

      if (socket.visitorId !== visitorId) {
        socket.visitorId = visitorId;
        visitors.set(visitorId, (visitors.get(visitorId) || 0) + 1);
      }

      io.emit("onlineUsers", visitors.size);
    });

    // Attach authenticated user to personal notification room
    socket.on("initUser", (userId) => {
      if (!userId) return;
      const normalizedId = String(userId);

      if (socket.userId === normalizedId) return;
      if (socket.userId) {
        socket.leave(`user_${socket.userId}`);
        decrementCount(onlineUsers, socket.userId);
      }

      socket.userId = normalizedId;
      onlineUsers.set(normalizedId, (onlineUsers.get(normalizedId) || 0) + 1);
      socket.join(`user_${normalizedId}`);
    });

    // Subscribe / unsubscribe to a specific joke's live comment feed
    socket.on("joinJokeRoom", (jokeId) => {
      const id = Number(jokeId);
      if (!Number.isInteger(id) || id <= 0) return;
      socket.join(`joke_${id}`);
    });

    socket.on("leaveJokeRoom", (jokeId) => {
      const id = Number(jokeId);
      if (!Number.isInteger(id) || id <= 0) return;
      socket.leave(`joke_${id}`);
    });

    socket.on("logout", () => {
      if (!socket.userId) return;
      socket.leave(`user_${socket.userId}`);
      decrementCount(onlineUsers, socket.userId);
      socket.userId = null;
    });

    socket.on("disconnect", () => {
      decrementCount(visitors, socket.visitorId);
      decrementCount(onlineUsers, socket.userId);
      io.emit("onlineUsers", visitors.size);
    });
  });

  return io;
};
