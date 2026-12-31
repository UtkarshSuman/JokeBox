/**
 * Real-time chat-bubble comment thread component with animated sticker reactions.
 * Loads and caches comments, subscribes to the joke's Socket.IO room, aligns your own
 * messages right like a modern messenger, and lets users send text or big animated stickers.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { getCommentsByJoke, addComment } from "../services/api";
import { useAuth } from "../context/AuthContext";
import { getInitials, getAvatarColor, getRelativeTime } from "../utils/formatters";
import StickerPicker from "./StickerPicker";
import { encodeSticker, parseSticker } from "../utils/stickers";
import socket from "../socket";
import "./CommentSection.css";

export default function CommentSection({ jokeId, cachedComments, setCommentsMap }) {
  const { user, isAuthenticated } = useAuth();
  const [comments, setComments] = useState(cachedComments || []);
  const [commentText, setCommentText] = useState("");
  const [showStickers, setShowStickers] = useState(false);
  const [loading, setLoading] = useState(!cachedComments);
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState("");

  const listRef = useRef(null);
  const pickerRef = useRef(null);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [comments.length]);

  useEffect(() => {
    const handleOutside = (event) => {
      if (pickerRef.current && !pickerRef.current.contains(event.target)) {
        setShowStickers(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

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

  const sendPayload = async (payload) => {
    setError("");
    setPosting(true);

    try {
      const saved = await addComment(jokeId, payload);
      appendUniqueComment(saved);
      return true;
    } catch (err) {
      setError(err.message);
      return false;
    } finally {
      setPosting(false);
    }
  };

  const handleSubmit = async () => {
    const trimmed = commentText.trim();
    if (!trimmed) return;
    const ok = await sendPayload(trimmed);
    if (ok) setCommentText("");
  };

  const handleSendSticker = async (sticker) => {
    setShowStickers(false);
    await sendPayload(encodeSticker(sticker));
  };

  return (
    <div className="comment-box">
      <div className="comment-header-row">
        <h4 className="comment-title">Live Thread · {comments.length}</h4>
        <span className="comment-sticker-hint">Stickers enabled ✨</span>
      </div>

      <div className="comment-list" ref={listRef}>
        {loading ? (
          <p className="loading">Loading thread...</p>
        ) : comments.length === 0 ? (
          <p className="empty">Start the chat — drop a reply or sticker! 😄</p>
        ) : (
          comments.map((c) => {
            const isMine =
              isAuthenticated &&
              (Number(c.user_id) === Number(user?.id) ||
                (!c.user_id && c.username === user?.name));
            const sticker = parseSticker(c.comment);

            return (
              <div
                key={c.id}
                className={`comment-row ${isMine ? "is-mine" : "is-other"}`}
              >
                {!isMine && (
                  <div
                    className="avatar avatar-xs"
                    style={{ background: getAvatarColor(c.username) }}
                  >
                    {getInitials(c.username)}
                  </div>
                )}

                <div
                  className={`comment-bubble ${sticker ? "is-sticker-bubble" : ""} ${
                    isMine ? "bubble-mine" : "bubble-other"
                  }`}
                >
                  <div className="comment-meta">
                    <span className="comment-user">{isMine ? "You" : c.username}</span>
                    <span className="comment-time">{getRelativeTime(c.created_at)}</span>
                  </div>

                  {sticker ? (
                    <div className="sticker-display" title={sticker.label}>
                      <span className="sticker-big-emoji">{sticker.emoji}</span>
                      <span className="sticker-caption">{sticker.label}</span>
                    </div>
                  ) : (
                    <div className="comment-text">{c.comment}</div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {error && <p className="comment-error">{error}</p>}

      {isAuthenticated ? (
        <div className="comment-composer-wrap" ref={pickerRef}>
          {showStickers && (
            <StickerPicker onSelect={handleSendSticker} disabled={posting} />
          )}

          <div className="comment-input-box">
            <button
              type="button"
              className={`sticker-trigger-btn ${showStickers ? "is-open" : ""}`}
              onClick={() => setShowStickers((prev) => !prev)}
              aria-label="Open stickers"
              title="Send a sticker"
              disabled={posting}
            >
              😊
            </button>

            <input
              type="text"
              placeholder="Write a reply..."
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleSubmit();
              }}
              maxLength={500}
            />

            <button
              type="button"
              className="comment-send-btn"
              onClick={handleSubmit}
              disabled={posting || !commentText.trim()}
            >
              {posting ? "..." : "Send"}
            </button>
          </div>
        </div>
      ) : (
        <p className="comment-login-hint">
          <Link to="/login">Sign in</Link> to reply or send animated stickers.
        </p>
      )}
    </div>
  );
}
