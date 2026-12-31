/**
 * Global authentication context providing reactive user state, login/logout helpers,
 * and Socket.IO user-room synchronization across the entire React app.
 */
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import socket from "../socket";
import {
  clearStoredSession,
  loginUser,
  loginDemoUser,
  registerUnauthorizedHandler,
} from "../services/api";

const AuthContext = createContext(null);

const readStoredUser = () => {
  const token = localStorage.getItem("token");
  const id = localStorage.getItem("userId");

  if (!token || token === "undefined" || token === "null" || !id) {
    return null;
  }

  return {
    id: Number(id),
    name: localStorage.getItem("name") || "User",
    email: localStorage.getItem("username") || "",
    role: localStorage.getItem("role") || "user",
    token,
  };
};

export function AuthProvider({ children }) {
  const [user, setUser] = useState(readStoredUser);

  const logout = useCallback(() => {
    socket.emit("logout");
    clearStoredSession();
    setUser(null);
  }, []);

  useEffect(() => {
    registerUnauthorizedHandler(() => {
      socket.emit("logout");
      setUser(null);
    });
  }, []);

  const applySession = useCallback((data) => {
    const nextUser = {
      id: Number(data.id),
      name: data.name,
      email: data.email,
      role: data.role,
      token: data.token,
    };

    setUser(nextUser);

    if (socket.connected) {
      socket.emit("initUser", nextUser.id);
    } else {
      socket.connect();
      socket.once("connect", () => {
        socket.emit("initUser", nextUser.id);
      });
    }

    return data;
  }, []);

  const login = useCallback(
    async (email, password) => {
      const data = await loginUser(email, password);
      return applySession(data);
    },
    [applySession]
  );

  const demoLogin = useCallback(async () => {
    const data = await loginDemoUser();
    return applySession(data);
  }, [applySession]);

  const value = {
    user,
    isAuthenticated: Boolean(user),
    isAdmin: user?.role === "admin",
    login,
    demoLogin,
    logout,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used inside an AuthProvider");
  }
  return context;
}
