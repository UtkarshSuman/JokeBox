/**
 * Main JokeBox feed component supporting cursor-based infinite scroll,
 * trending ranking, random lookup, ID search, optimistic CRUD operations,
 * real-time Socket.IO sync (likes, comments, new/updated/deleted jokes), and inline toasts.
 */
import { useCallback, useEffect, useRef, useState } from "react";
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
import TopNav from "./TopNav";
import CommentSection from "./CommentSection";
import "./CommentSection.css";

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

  // Fetch paginated jokes using cursor
  const fetchJokes = useCallback(async (reset = false) => {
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
  }, [cursor, hasMore]);

  // Initial feed load
  useEffect(() => {
    fetchJokes(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Join Socket.IO rooms for loaded jokes
  useEffect(() => {
    jokes.forEach((j) => {
      if (!joinedRoomsRef.current.has(j.id) && j.id > 0) {
        socket.emit("joinJokeRoom", j.id);
        joinedRoomsRef.current.add(j.id);
      }
    });
  }, [jokes]);

  // Debounced infinite scroll (only in "latest" feed mode)
  useEffect(() => {
    if (mode !== "latest") return undefined;

    let timeout;
    const handleScroll = () => {
      clearTimeout(timeout);
      timeout = setTimeout(() => {
        const nearBottom =
          window.innerHeight + document.documentElement.scrollTop + 120 >=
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

  // Real-time Socket.IO feed listeners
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

    // Optimistically prepend to newest-first feed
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
      showToast("Joke posted!", "success");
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
      showToast("Please log in to like jokes.", "error");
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
          Array.from({ length: 6 }, (_, i) => ({
            id: Date.now() + i,
            left: Math.random() * 40 - 20,
          }))
        );
        setTimeout(() => {
          setHearts([]);
          setActiveLikeId(null);
        }, 900);
      }
    } catch (err) {
      showToast(err.message, "error");
    }
  };

  return (
    <div className="page-bg">
      <TopNav />

      {toast && (
        <div className={`toast-banner toast-${toast.type}`} role="status">
          {toast.message}
        </div>
      )}

      <h1 className="welcome-text">
        {isAuthenticated ? `Welcome back, ${user?.name} 👋` : "Share a laugh, live with the world"}
      </h1>

      <div className="jokes-container">
        <h2>😂 Jokes Corner</h2>

        <div className="button-group">
          <button
            type="button"
            className={mode === "latest" ? "active-tab" : ""}
            onClick={handleGetAll}
          >
            Latest Feed
          </button>
          <button
            type="button"
            className={mode === "trending" ? "active-tab" : ""}
            onClick={handleTrending}
          >
            Trending
          </button>
          <button
            type="button"
            className={mode === "single" ? "active-tab" : ""}
            onClick={handleRandom}
          >
            Random Joke
          </button>
        </div>

        <div className="input-group">
          <input
            placeholder="Find joke by ID..."
            value={jokeId}
            onChange={(e) => setJokeId(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleGetById();
            }}
          />
          <button type="button" onClick={handleGetById}>
            Find Joke
          </button>
        </div>

        <div className="input-group input-group-multiline">
          <textarea
            className="joke-textarea"
            rows={3}
            placeholder={
              isAuthenticated
                ? "Write a new joke... (Enter adds a new line)"
                : "Log in to share your own joke..."
            }
            value={newJoke}
            onChange={(e) => setNewJoke(e.target.value)}
            maxLength={1000}
          />
          <button type="button" onClick={handleAddJoke}>
            Add Joke
          </button>
        </div>

        {loading && jokes.length === 0 && <p>Loading jokes...</p>}
        {error && <p className="error">{error}</p>}
        {!loading && !error && jokes.length === 0 && (
          <p>No jokes yet — be the first to drop a punchline!</p>
        )}

        <ul className="jokes-list">
          {jokes.map((j) => {
            const isAuthor = isAuthenticated && Number(user?.id) === Number(j.author_id);
            const canManage = isAuthor || isAdmin;

            return (
              <li key={j.id} className="joke-card">
                {editingId === j.id ? (
                  <>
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
                    <button type="button" onClick={() => handleUpdate(j.id)}>
                      Save
                    </button>
                    <button type="button" onClick={() => setEditingId(null)}>
                      Cancel
                    </button>
                  </>
                ) : (
                  <>
                    <p>{j.content}</p>
                    <small>
                      By: {j.author_name}
                      {isAuthor && <span className="you-badge">You</span>}
                      {j.id > 0 && <span className="joke-id-tag">#{j.id}</span>}
                    </small>

                    <div className="joke-actions">
                      <div className="like-container">
                        <button
                          type="button"
                          className="like-btn"
                          onClick={() => handleLike(j.id)}
                        >
                          ❤️ {j.likes}
                        </button>

                        {activeLikeId === j.id &&
                          hearts.map((h) => (
                            <span
                              key={h.id}
                              className="floating-heart"
                              style={{ left: `${h.left}px` }}
                            >
                              ❤️
                            </span>
                          ))}
                      </div>

                      <button
                        type="button"
                        className="comment-toggle-btn"
                        onClick={() =>
                          setOpenComments(openComments === j.id ? null : j.id)
                        }
                      >
                        💬 {j.comments_count}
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
          <p className="loading-text">Loading more jokes...</p>
        )}

        {mode === "latest" && !hasMore && !loading && jokes.length > 0 && (
          <p className="end-message">That&apos;s all folks — no more jokes left!</p>
        )}
      </div>
    </div>
  );
}
