/**
 * Main JokeBox feed component styled as a modern real-time community/communication app.
 * Features a responsive two-column desktop layout (sticky composer & filters sidebar +
 * animated joke stream), single-column tablet/mobile view, avatars, relative timestamps,
 * multi-emoji reaction bursts, cursor-based infinite scroll, and live Socket.IO updates.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import socket from "../socket";
import { useAuth } from "../context/AuthContext";
import {
  getAllJokes,
  getTrendingJokes,
  getRandomJoke,
  getJokeById,
  addJoke,
  deleteJoke,
  updateJoke,
  likeJoke,
  normalizeJoke,
} from "../services/api";
import { getInitials, getAvatarColor, getRelativeTime } from "../utils/formatters";
import TopNav from "./TopNav";
import CommentSection from "./CommentSection";
import "./CommentSection.css";

const REACTION_EMOJIS = ["❤️", "😂", "🔥", "✨", "👏", "❤️"];

export default function Jokes() {
  const { user, isAuthenticated, isAdmin } = useAuth();

  const [jokes, setJokes] = useState([]);
  const [jokeId, setJokeId] = useState("");
  const [newJoke, setNewJoke] = useState("");
  const [editingId, setEditingId] = useState(null);
  const [editText, setEditText] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [toast, setToast] = useState(null);
  const [hearts, setHearts] = useState([]);
  const [activeLikeId, setActiveLikeId] = useState(null);
  const [openComments, setOpenComments] = useState(null);
  const [commentsMap, setCommentsMap] = useState({});
  const [mode, setMode] = useState("latest"); // "latest" | "trending" | "single"
  const [hasMore, setHasMore] = useState(true);
  const [cursor, setCursor] = useState(null);

  const fetchingRef = useRef(false);
  const joinedRoomsRef = useRef(new Set());
  const toastTimerRef = useRef(null);

  const showToast = useCallback((message, type = "info") => {
    clearTimeout(toastTimerRef.current);
    setToast({ message, type });
    toastTimerRef.current = setTimeout(() => setToast(null), 3000);
  }, []);

  useEffect(() => {
    return () => clearTimeout(toastTimerRef.current);
  }, []);

  const fetchJokes = useCallback(
    async (reset = false) => {
      if (fetchingRef.current) return;
      if (!reset && !hasMore) return;

      fetchingRef.current = true;
      setLoading(true);
      if (reset) setError(null);

      try {
        const data = await getAllJokes(reset ? null : cursor, 10);
        const incoming = data.jokes || [];

        setJokes((prev) => {
          if (reset) return incoming;
          const existingIds = new Set(prev.map((j) => Number(j.id)));
          const uniqueIncoming = incoming.filter((j) => !existingIds.has(Number(j.id)));
          return [...prev, ...uniqueIncoming];
        });

        setHasMore(data.hasMore);
        setCursor(data.nextCursor);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
        fetchingRef.current = false;
      }
    },
    [cursor, hasMore]
  );

  useEffect(() => {
    fetchJokes(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    jokes.forEach((j) => {
      if (!joinedRoomsRef.current.has(j.id) && j.id > 0) {
        socket.emit("joinJokeRoom", j.id);
        joinedRoomsRef.current.add(j.id);
      }
    });
  }, [jokes]);

  useEffect(() => {
    if (mode !== "latest") return undefined;

    let timeout;
    const handleScroll = () => {
      clearTimeout(timeout);
      timeout = setTimeout(() => {
        const nearBottom =
          window.innerHeight + document.documentElement.scrollTop + 140 >=
          document.documentElement.scrollHeight;

        if (nearBottom && hasMore && !loading && !fetchingRef.current) {
          fetchJokes(false);
        }
      }, 200);
    };

    window.addEventListener("scroll", handleScroll);
    return () => {
      clearTimeout(timeout);
      window.removeEventListener("scroll", handleScroll);
    };
  }, [mode, hasMore, loading, fetchJokes]);

  useEffect(() => {
    const handleLikeUpdate = (data) => {
      setJokes((prev) =>
        prev.map((j) =>
          Number(j.id) === Number(data.jokeId) ? { ...j, likes: data.likes } : j
        )
      );
    };

    const handleCommentCount = (data) => {
      setJokes((prev) =>
        prev.map((j) =>
          Number(j.id) === Number(data.jokeId)
            ? { ...j, comments_count: data.commentsCount }
            : j
        )
      );
    };

    const handleJokeCreated = (joke) => {
      const normalized = normalizeJoke(joke);
      setJokes((prev) => {
        if (prev.some((j) => Number(j.id) === normalized.id)) return prev;
        return mode === "latest" ? [normalized, ...prev] : prev;
      });
    };

    const handleJokeUpdated = (joke) => {
      const normalized = normalizeJoke(joke);
      setJokes((prev) =>
        prev.map((j) => (Number(j.id) === normalized.id ? normalized : j))
      );
    };

    const handleJokeDeleted = ({ jokeId: deletedId }) => {
      setJokes((prev) => prev.filter((j) => Number(j.id) !== Number(deletedId)));
    };

    socket.on("likeUpdated", handleLikeUpdate);
    socket.on("commentCountUpdated", handleCommentCount);
    socket.on("jokeCreated", handleJokeCreated);
    socket.on("jokeUpdated", handleJokeUpdated);
    socket.on("jokeDeleted", handleJokeDeleted);

    return () => {
      socket.off("likeUpdated", handleLikeUpdate);
      socket.off("commentCountUpdated", handleCommentCount);
      socket.off("jokeCreated", handleJokeCreated);
      socket.off("jokeUpdated", handleJokeUpdated);
      socket.off("jokeDeleted", handleJokeDeleted);
    };
  }, [mode]);

  const handleGetAll = () => {
    setMode("latest");
    setError(null);
    setHasMore(true);
    setCursor(null);
    fetchJokes(true);
  };

  const handleTrending = async () => {
    setError(null);
    setLoading(true);
    setMode("trending");
    setHasMore(false);
    setCursor(null);

    try {
      const trending = await getTrendingJokes();
      setJokes(trending);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleRandom = async () => {
    setLoading(true);
    setError(null);
    setMode("single");
    setHasMore(false);
    setCursor(null);

    try {
      const randomJoke = await getRandomJoke();
      setJokes([randomJoke]);
    } catch (err) {
      setError(err.message || "Failed to fetch random joke");
    } finally {
      setLoading(false);
    }
  };

  const handleGetById = async () => {
    const trimmed = jokeId.trim();
    if (!trimmed || Number.isNaN(Number(trimmed))) {
      setError("Please enter a valid numeric joke ID");
      return;
    }

    setLoading(true);
    setError(null);
    setMode("single");
    setHasMore(false);
    setCursor(null);

    try {
      const found = await getJokeById(trimmed);
      setJokes([found]);
      setJokeId("");
    } catch (err) {
      setError(err.message || "Joke not found");
      setJokes([]);
    } finally {
      setLoading(false);
    }
  };

  const handleAddJoke = async () => {
    if (!isAuthenticated) {
      showToast("Please log in to post a joke.", "error");
      return;
    }

    const content = newJoke.trim();
    if (!content) return;

    const tempId = -Date.now();
    const tempJoke = normalizeJoke({
      id: tempId,
      content,
      author_name: user?.name || "You",
      author_id: user?.id,
      comments_count: 0,
      likes: 0,
    });

    setJokes((prev) => [tempJoke, ...prev]);
    setNewJoke("");

    try {
      const created = await addJoke(content);
      setJokes((prev) => {
        const alreadyExists = prev.some((j) => Number(j.id) === Number(created.id));
        if (alreadyExists) {
          return prev.filter((j) => j.id !== tempId);
        }
        return prev.map((j) => (j.id === tempId ? created : j));
      });
      showToast("Punchline posted live! 🎉", "success");
    } catch (err) {
      setJokes((prev) => prev.filter((j) => j.id !== tempId));
      setNewJoke(content);
      showToast(err.message || "Failed to add joke", "error");
    }
  };

  const handleDelete = async (id) => {
    const previousJokes = jokes;
    setJokes((prev) => prev.filter((j) => j.id !== id));

    try {
      await deleteJoke(id);
      showToast("Joke deleted", "info");
    } catch (err) {
      setJokes(previousJokes);
      showToast(err.message, "error");
    }
  };

  const handleStartEdit = (joke) => {
    setEditingId(joke.id);
    setEditText(joke.content);
  };

  const handleUpdate = async (id) => {
    const trimmed = editText.trim();
    if (!trimmed) {
      showToast("Joke content cannot be empty.", "error");
      return;
    }

    try {
      const updated = await updateJoke(id, trimmed);
      setJokes((prev) => prev.map((j) => (j.id === id ? updated : j)));
      setEditingId(null);
      setEditText("");
      showToast("Joke updated!", "success");
    } catch (err) {
      showToast(err.message, "error");
    }
  };

  const handleLike = async (id) => {
    if (!isAuthenticated) {
      showToast("Please log in to react to jokes.", "error");
      return;
    }

    try {
      const updated = await likeJoke(id);
      setJokes((prev) =>
        prev.map((j) => (j.id === id ? { ...j, likes: updated.likes } : j))
      );

      if (updated.liked) {
        setActiveLikeId(id);
        setHearts(
          REACTION_EMOJIS.map((emoji, i) => ({
            id: `${Date.now()}-${i}`,
            emoji,
            left: (i - 2.5) * 14,
            delay: i * 50,
          }))
        );
        setTimeout(() => {
          setHearts([]);
          setActiveLikeId(null);
        }, 950);
      }
    } catch (err) {
      showToast(err.message, "error");
    }
  };

  const insertEmojiToComposer = (emoji) => {
    setNewJoke((prev) => `${prev}${prev && !prev.endsWith(" ") ? " " : ""}${emoji}`);
  };

  return (
    <div className="page-bg">
      <TopNav />

      {toast && (
        <div className={`toast-banner toast-${toast.type}`} role="status">
          {toast.message}
        </div>
      )}

      <div className="app-shell">
        {/* ── LEFT / TOP: Sticky Composer & Discovery Panel ── */}
        <aside className="app-sidebar">
          <div className="hero-card">
            <div className="hero-chip">LIVE ROOM</div>
            <h1 className="hero-title">
              {isAuthenticated ? `Hey, ${user?.name} 👋` : "Drop a punchline"}
            </h1>
            <p className="hero-subtitle">
              Real-time jokes, sticker reactions &amp; live chats — instant across every device.
            </p>
          </div>

          <div className="composer-card">
            <div className="composer-header">
              <div
                className="avatar avatar-sm"
                style={{
                  background: isAuthenticated
                    ? getAvatarColor(user?.name)
                    : "linear-gradient(135deg, #b5aca0, #8c8075)",
                }}
              >
                {isAuthenticated ? getInitials(user?.name) : "JB"}
              </div>
              <span className="composer-title">
                {isAuthenticated ? "Share a joke" : "Join the conversation"}
              </span>
            </div>

            <textarea
              className="joke-textarea"
              rows={3}
              placeholder={
                isAuthenticated
                  ? "Write or paste a multi-line joke...\n(Enter adds a new line)"
                  : "Sign in to share your own jokes and react with stickers!"
              }
              value={newJoke}
              onChange={(e) => setNewJoke(e.target.value)}
              maxLength={1000}
            />

            <div className="composer-footer">
              <div className="quick-emoji-row" aria-label="Quick emoji reactions">
                {["😂", "🤣", "🔥", "💀", "👏"].map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    className="quick-emoji-btn"
                    onClick={() => insertEmojiToComposer(emoji)}
                    title={`Insert ${emoji}`}
                  >
                    {emoji}
                  </button>
                ))}
              </div>
              <span className="char-count">{newJoke.length}/1000</span>
            </div>

            {isAuthenticated ? (
              <button
                type="button"
                className="primary-post-btn"
                onClick={handleAddJoke}
                disabled={!newJoke.trim()}
              >
                Post Joke ✨
              </button>
            ) : (
              <Link to="/login" className="primary-post-btn primary-link-btn">
                Sign in to Post
              </Link>
            )}
          </div>

          <div className="filter-card">
            <div className="filter-label">Explore</div>
            <div className="button-group">
              <button
                type="button"
                className={mode === "latest" ? "active-tab" : ""}
                onClick={handleGetAll}
              >
                🕒 Latest
              </button>
              <button
                type="button"
                className={mode === "trending" ? "active-tab" : ""}
                onClick={handleTrending}
              >
                🔥 Trending
              </button>
              <button
                type="button"
                className={mode === "single" ? "active-tab" : ""}
                onClick={handleRandom}
              >
                🎲 Surprise Me
              </button>
            </div>

            <div className="input-group search-group">
              <input
                placeholder="Jump to Joke #ID..."
                value={jokeId}
                onChange={(e) => setJokeId(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleGetById();
                }}
              />
              <button type="button" onClick={handleGetById}>
                Find
              </button>
            </div>
          </div>
        </aside>

        {/* ── RIGHT / MAIN: Live Joke Feed ── */}
        <main className="app-feed">
          <div className="feed-header">
            <h2>
              {mode === "latest"
                ? "Latest Jokes"
                : mode === "trending"
                ? "Trending Right Now 🔥"
                : "Spotlight Joke ✨"}
            </h2>
            <span className="feed-count-pill">
              {jokes.length} {jokes.length === 1 ? "post" : "posts"}
            </span>
          </div>

          {loading && jokes.length === 0 && (
            <div className="skeleton-list" aria-label="Loading jokes">
              {[0, 1, 2].map((i) => (
                <div key={i} className="joke-skeleton" />
              ))}
            </div>
          )}

          {error && <p className="error">{error}</p>}

          {!loading && !error && jokes.length === 0 && (
            <div className="empty-feed-card">
              <div className="empty-feed-emoji">🎤</div>
              <p>No jokes yet — be the first to break the silence!</p>
            </div>
          )}

          <ul className="jokes-list">
            {jokes.map((j, idx) => {
              const isAuthor = isAuthenticated && Number(user?.id) === Number(j.author_id);
              const canManage = isAuthor || isAdmin;

              return (
                <li
                  key={j.id}
                  className="joke-card animated-card"
                  style={{ animationDelay: `${Math.min(idx, 8) * 45}ms` }}
                >
                  {editingId === j.id ? (
                    <div className="edit-mode-box">
                      <textarea
                        className="joke-textarea"
                        rows={3}
                        value={editText}
                        onChange={(e) => setEditText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Escape") setEditingId(null);
                        }}
                        maxLength={1000}
                        autoFocus
                      />
                      <div className="edit-mode-actions">
                        <button
                          type="button"
                          className="save-btn"
                          onClick={() => handleUpdate(j.id)}
                        >
                          Save Changes
                        </button>
                        <button
                          type="button"
                          className="cancel-btn"
                          onClick={() => setEditingId(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="joke-card-header">
                        <div
                          className="avatar"
                          style={{ background: getAvatarColor(j.author_name) }}
                        >
                          {getInitials(j.author_name)}
                        </div>
                        <div className="joke-meta">
                          <div className="joke-author-row">
                            <span className="joke-author-name">{j.author_name}</span>
                            {isAuthor && <span className="you-badge">You</span>}
                          </div>
                          <span className="joke-time-row">
                            {getRelativeTime(j.created_at)}
                            {j.id > 0 && <span className="joke-id-tag">· #{j.id}</span>}
                          </span>
                        </div>
                      </div>

                      <p className="joke-content">{j.content}</p>

                      <div className="joke-actions">
                        <div className="like-container">
                          <button
                            type="button"
                            className={`like-btn ${activeLikeId === j.id ? "is-popping" : ""}`}
                            onClick={() => handleLike(j.id)}
                          >
                            <span className="reaction-icon">❤️</span>
                            <span>{j.likes}</span>
                          </button>

                          {activeLikeId === j.id &&
                            hearts.map((h) => (
                              <span
                                key={h.id}
                                className="floating-heart"
                                style={{
                                  left: `${h.left}px`,
                                  animationDelay: `${h.delay}ms`,
                                }}
                              >
                                {h.emoji}
                              </span>
                            ))}
                        </div>

                        <button
                          type="button"
                          className={`comment-toggle-btn ${
                            openComments === j.id ? "is-active" : ""
                          }`}
                          onClick={() =>
                            setOpenComments(openComments === j.id ? null : j.id)
                          }
                        >
                          <span>💬</span>
                          <span>{j.comments_count}</span>
                          <span className="comment-toggle-label">
                            {openComments === j.id ? "Hide" : "Chat"}
                          </span>
                        </button>

                        {canManage && j.id > 0 && (
                          <div className="manage-actions">
                            <button
                              type="button"
                              className="edit-btn"
                              onClick={() => handleStartEdit(j)}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              className="delete-btn"
                              onClick={() => handleDelete(j.id)}
                            >
                              Delete
                            </button>
                          </div>
                        )}
                      </div>

                      {openComments === j.id && j.id > 0 && (
                        <CommentSection
                          jokeId={j.id}
                          cachedComments={commentsMap[j.id]}
                          setCommentsMap={setCommentsMap}
                        />
                      )}
                    </>
                  )}
                </li>
              );
            })}
          </ul>

          {loading && jokes.length > 0 && (
            <p className="loading-text">Loading more punchlines...</p>
          )}

          {mode === "latest" && !hasMore && !loading && jokes.length > 0 && (
            <p className="end-message">That&apos;s all folks — you&apos;ve reached the end! 🎉</p>
          )}
        </main>
      </div>
    </div>
  );
}
