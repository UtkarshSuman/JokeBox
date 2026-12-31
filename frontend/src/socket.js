/**
 * Singleton Socket.IO client configured from `VITE_API_URL`.
 * Uses manual connection (`autoConnect: false`) so `App.jsx` controls lifecycle
 * and attaches visitor/user identity before emitting events.
 */
import { io } from "socket.io-client";

const SOCKET_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";

const socket = io(SOCKET_URL, {
  autoConnect: false,
  transports: ["websocket", "polling"],
  withCredentials: true,
});

export default socket;
