/**
 * Sticky top navigation bar displaying the JokeBox brand, live online visitor count,
 * real-time notification dropdown (authenticated users only), and auth controls.
 */
import { useEffect, useState, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import socket from "../socket";
import { useAuth } from "../context/AuthContext";
import {
  getOnlineUsers,
  getNotifications,
  getNotificationCount,
  markNotificationRead,
  markAllNotificationsRead,
  deleteNotification,
  getDataSource,
  subscribeDataSource,
} from "../services/api";
import { getInitials, getAvatarColor } from "../utils/formatters";
import "./CommentSection.css";

export default function TopNav() {
  const navigate = useNavigate();
  const { user, isAuthenticated, logout } = useAuth();
  const [onlineUsers, setOnlineUsers] = useState(0);
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [dataSource, setDataSource] = useState(getDataSource);
  const dropdownRef = useRef(null);

  useEffect(() => subscribeDataSource(setDataSource), []);

  // Live online visitors count (initial REST fetch + Socket.IO stream)
  useEffect(() => {
    let active = true;

    getOnlineUsers()
      .then((count) => {
        if (active) setOnlineUsers(count);
      })
      .catch(() => {});

    const handleOnlineUsers = (count) => setOnlineUsers(Number(count) || 0);
    socket.on("onlineUsers", handleOnlineUsers);

    return () => {
      active = false;
      socket.off("onlineUsers", handleOnlineUsers);
    };
  }, []);

  // Load notifications only for authenticated users
  useEffect(() => {
    if (!isAuthenticated) {
      return undefined;
    }

    let active = true;

    const loadNotifications = async () => {
      try {
        const [items, count] = await Promise.all([
          getNotifications(),
          getNotificationCount(),
        ]);
        if (active) {
          setNotifications(items);
          setUnreadCount(count);
        }
      } catch {
        // Silent failure: 401 is handled globally by AuthContext interceptor
      }
    };

    loadNotifications();

    const handleNewNotification = (item) => {
      setNotifications((prev) => {
        if (item.id && prev.some((n) => n.id === item.id)) return prev;
        return [item, ...prev];
      });
    };

    const handleNotificationCount = (data) => {
      setUnreadCount(Number(data.count) || 0);
    };

    socket.on("notification", handleNewNotification);
    socket.on("notificationCount", handleNotificationCount);

    return () => {
      active = false;
      socket.off("notification", handleNewNotification);
      socket.off("notificationCount", handleNotificationCount);
    };
  }, [isAuthenticated, user?.id]);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleOutsideClick = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  const handleLogout = () => {
    setNotifications([]);
    setUnreadCount(0);
    setOpen(false);
    logout();
    navigate("/login", { replace: true });
  };

  const handleBellClick = async () => {
    const nextOpen = !open;
    setOpen(nextOpen);

    if (nextOpen && unreadCount > 0) {
      try {
        await markAllNotificationsRead();
        setUnreadCount(0);
        setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
      } catch {
        // Non-critical UI action
      }
    }
  };

  const handleNotificationClick = async (notification) => {
    if (!notification.is_read && notification.id) {
      try {
        await markNotificationRead(notification.id);
        setNotifications((prev) =>
          prev.map((item) =>
            item.id === notification.id ? { ...item, is_read: true } : item
          )
        );
        setUnreadCount((prev) => Math.max(prev - 1, 0));
      } catch {
        // Non-critical UI action
      }
    }

    setOpen(false);
    if (notification.joke_id) {
      navigate(`/joke/${notification.joke_id}`);
    }
  };

  const handleDelete = async (event, id) => {
    event.stopPropagation();
    try {
      await deleteNotification(id);
      setNotifications((prev) => prev.filter((n) => n.id !== id));
    } catch {
      // Non-critical UI action
    }
  };

  return (
    <header className="top-nav-wrap">
      <nav className="top-nav">
        <Link to="/" className="brand" style={{ textDecoration: "none" }}>
          <span className="brand-mark" aria-hidden="true">
            <span className="brand-dot" />
          </span>
          <span className="brand-text">
            <span className="brand-title">JokeBox</span>
            <span className="brand-tagline">live comedy room</span>
          </span>
        </Link>

        <div className="nav-right">
          {dataSource === "fallback" && (
            <div
              className="fallback-badge"
              title="Primary database is paused — serving cached data with live local persistence"
            >
              Cached Mode
            </div>
          )}

          <div className="online-badge" title="Active visitors right now">
            <span className="live-dot" aria-hidden="true" />
            {onlineUsers} Online
          </div>

          <div className="auth-group">
            {isAuthenticated ? (
              <>
                <Link to="/dashboard" className="user-pill" title="View profile">
                  <span
                    className="avatar avatar-nav"
                    style={{ background: getAvatarColor(user?.name) }}
                  >
                    {getInitials(user?.name)}
                  </span>
                  <span className="user-pill-name">{user?.name}</span>
                  {user?.role === "admin" && <span className="admin-tag">Admin</span>}
                </Link>

                <div className="notification-wrapper" ref={dropdownRef}>
                  <button
                    type="button"
                    className="bell-btn"
                    onClick={handleBellClick}
                    aria-label="Notifications"
                  >
                    🔔
                    {unreadCount > 0 && <span className="badge">{unreadCount}</span>}
                  </button>

                  {open && (
                    <div className="notification-dropdown">
                      <div className="notification-header">Notifications</div>
                      {notifications.length === 0 ? (
                        <p className="notification-empty">You&apos;re all caught up!</p>
                      ) : (
                        notifications.map((n, idx) => (
                          <div
                            key={n.id ?? idx}
                            className={`notification-item ${n.is_read ? "is-read" : ""}`}
                            onClick={() => handleNotificationClick(n)}
                          >
                            <span className="notification-msg">{n.message}</span>
                            {n.id && (
                              <button
                                type="button"
                                className="notification-delete"
                                onClick={(e) => handleDelete(e, n.id)}
                                aria-label="Delete notification"
                              >
                                ×
                              </button>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>

                <button type="button" className="btn-auth btn-logout" onClick={handleLogout}>
                  Logout
                </button>
              </>
            ) : (
              <button
                type="button"
                className="btn-auth btn-logout"
                onClick={() => navigate("/login")}
              >
                Login
              </button>
            )}
          </div>
        </div>
      </nav>
    </header>
  );
}
