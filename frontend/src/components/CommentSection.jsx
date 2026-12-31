/**
 * Real-time comment thread component for a single joke.
 * Loads and caches comments, subscribes to the joke's Socket.IO room,
 * deduplicates optimistic and socket-delivered comments, and shows inline feedback.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { getCommentsByJoke, addComment } from "../services/api";
import { useAuth } from "../context/AuthContext";
import socket from "../socket";
import "./CommentSection.css";

export default function CommentSection({ jokeId, cachedComments, setCommentsMap }) {
  const { isAuthenticated } = useAuth();
  const [comments, setComments] = useState(cachedComments || []);
  const [commentText, setCommentText] = useState("");
  const [loading, setLoading] = useState(!cachedComments);
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState("");
  const listRef = useRef(null);

  // Auto-scroll to newest comment
  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [comments.length]);

  const appendUniqueComment = useCallback(
    (incoming) => {
      setComments((prev) => {
        if (prev.some((c) => Number(c.id) === Number(incoming.id))) {
          return prev;
        }
        return [...prev, incoming];
      });

      setCommentsMap((prev) => {
        const existing = prev[jokeId] || [];
        if (existing.some((c) => Number(c.id) === Number(incoming.id))) {
          return prev;
        }
        return {
          ...prev,
          [jokeId]: [...existing, incoming],
        };
      });
    },
    [jokeId, setCommentsMap]
  );

  const hasCachedRef = useRef(Boolean(cachedComments));
  useEffect(() => {
    hasCachedRef.current = Boolean(cachedComments);
  }, [cachedComments]);

  useEffect(() => {
    let active = true;

    const loadComments = async () => {
      try {
        setLoading(true);
        const data = await getCommentsByJoke(jokeId);
        if (!active) return;

        setComments(data);
        setCommentsMap((prev) => ({
          ...prev,
          [jokeId]: data,
        }));
      } catch (err) {
        if (active) setError(err.message);
      } finally {
        if (active) setLoading(false);
      }
    };

    if (!hasCachedRef.current) {
      loadComments();
    }

    socket.emit("joinJokeRoom", Number(jokeId));

    const handleNewComment = (data) => {
      if (Number(data.jokeId) === Number(jokeId) && data.comment) {
        appendUniqueComment(data.comment);
      }
    };

    socket.on("newComment", handleNewComment);

    return () => {
      active = false;
      socket.off("newComment", handleNewComment);
    };
  }, [jokeId, appendUniqueComment, setCommentsMap]);

  const handleSubmit = async () => {
    const trimmed = commentText.trim();
    if (!trimmed) return;

    setError("");
    setPosting(true);

    try {
      const saved = await addComment(jokeId, trimmed);
      appendUniqueComment(saved);
      setCommentText("");
    } catch (err) {
      setError(err.message);
    } finally {
      setPosting(false);
    }
  };

  return (
    <div className="comment-box">
      <h4 className="comment-title">Comments ({comments.length})</h4>

      <div className="comment-list" ref={listRef}>
        {loading ? (
          <p className="loading">Loading comments...</p>
        ) : comments.length === 0 ? (
          <p className="empty">No comments yet — be the first!</p>
        ) : (
          comments.map((c) => (
            <div key={c.id} className="comment-item">
              <div className="comment-user">{c.username}</div>
              <div className="comment-text">{c.comment}</div>
            </div>
          ))
        )}
      </div>

      {error && <p className="comment-error">{error}</p>}

      {isAuthenticated ? (
        <div className="comment-input-box">
          <input
            type="text"
            placeholder="Write a comment..."
            value={commentText}
            onChange={(e) => setCommentText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleSubmit();
            }}
            maxLength={500}
          />
          <button type="button" onClick={handleSubmit} disabled={posting || !commentText.trim()}>
            {posting ? "..." : "Post"}
          </button>
        </div>
      ) : (
        <p className="comment-login-hint">
          <Link to="/login">Sign in</Link> to leave a comment.
        </p>
      )}
    </div>
  );
}
