/**
 * Top-level application component configuring routing, AuthProvider,
 * and the Socket.IO connection lifecycle (visitor presence + user notifications).
 */
import { useEffect } from "react";
import { BrowserRouter, Routes, Route, Navigate, useNavigate } from "react-router-dom";
import socket from "./socket";
import { AuthProvider, useAuth } from "./context/AuthContext";
import Home from "./pages/home";
import AuthModal from "./pages/AuthModal";
import JokeDetail from "./pages/JokeDetail";
import Dashboard from "./pages/Dashboard";
import ProtectedRoute from "./components/ProtectedRoute";

function SocketLifecycle() {
  const { user } = useAuth();

  useEffect(() => {
    let visitorId = localStorage.getItem("visitorId");
    if (!visitorId) {
      visitorId = crypto.randomUUID();
      localStorage.setItem("visitorId", visitorId);
    }

    const handleConnect = () => {
      socket.emit("registerVisitor", visitorId);
      if (user?.id) {
        socket.emit("initUser", user.id);
      }
    };

    socket.on("connect", handleConnect);

    if (!socket.connected) {
      socket.connect();
    } else {
      handleConnect();
    }

    return () => {
      socket.off("connect", handleConnect);
    };
  }, [user?.id]);

  return null;
}

function LoginRoute() {
  const navigate = useNavigate();
  return <AuthModal onClose={() => navigate("/", { replace: true })} />;
}

export default function App() {
  return (
    <AuthProvider>
      <SocketLifecycle />
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/login" element={<LoginRoute />} />
          <Route path="/joke/:id" element={<JokeDetail />} />
          <Route
            path="/dashboard"
            element={
              <ProtectedRoute>
                <Dashboard />
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
