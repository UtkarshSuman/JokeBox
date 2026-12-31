/**
 * Dedicated joke detail page (`/joke/:id`) used for notification deep-links.
 * Displays the joke, real-time like count, and live comment thread.
 */
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import TopNav from "../components/TopNav";
import CommentSection from "../components/CommentSection";
import { getJokeById, likeJoke } from "../services/api";
import { useAuth } from "../context/AuthContext";
import socket from "../socket";

export default function JokeDetail() {
  const { id } = useParams();
  const { isAuthenticated } = useAuth();
  const [joke, setJoke] = useState(null);
  const [commentsMap, setCommentsMap] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    const loadJoke = async () => {
      setLoading(true);
      setError("");
      try {
        const data = await getJokeById(id);
        if (active) setJoke(data);
      } catch (err) {
        if (active) setError(err.message);
      } finally {
        if (active) setLoading(false);
      }
    };

    loadJoke();
    socket.emit("joinJokeRoom", Number(id));

    return () => {
      active = false;
      socket.emit("leaveJokeRoom", Number(id));
    };
  }, [id]);

  useEffect(() => {
    const handleLikeUpdate = (data) => {
      if (Number(data.jokeId) === Number(id)) {
        setJoke((prev) => (prev ? { ...prev, likes: data.likes } : prev));
      }
    };

    const handleCommentCount = (data) => {
      if (Number(data.jokeId) === Number(id)) {
        setJoke((prev) =>
          prev ? { ...prev, comments_count: data.commentsCount } : prev
        );
      }
    };

    socket.on("likeUpdated", handleLikeUpdate);
    socket.on("commentCountUpdated", handleCommentCount);

    return () => {
      socket.off("likeUpdated", handleLikeUpdate);
      socket.off("commentCountUpdated", handleCommentCount);
    };
  }, [id]);

  const handleLike = async () => {
    if (!isAuthenticated) {
      setError("Please log in to like jokes.");
      return;
    }

    try {
      const updated = await likeJoke(id);
      setJoke((prev) => (prev ? { ...prev, likes: updated.likes } : prev));
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="page-bg">
      <TopNav />
      <div className="jokes-container">
        <div style={{ marginBottom: "1rem" }}>
          <Link to="/" className="back-link">
            ← Back to all jokes
          </Link>
        </div>

        {loading && <p>Loading joke...</p>}
        {error && <p className="error">{error}</p>}

        {!loading && joke && (
          <div className="joke-card">
            <p>{joke.content}</p>
            <small>
              By: {joke.author_name} · {new Date(joke.created_at).toLocaleString()}
            </small>

            <div className="joke-actions">
              <button className="like-btn" onClick={handleLike}>
                ❤️ {joke.likes}
              </button>
              <span className="comment-count-pill">💬 {joke.comments_count}</span>
            </div>

            <CommentSection
              jokeId={joke.id}
              cachedComments={commentsMap[joke.id]}
              setCommentsMap={setCommentsMap}
            />
          </div>
        )}
      </div>
    </div>
  );
}
