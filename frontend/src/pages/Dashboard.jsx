/**
 * Protected user dashboard displaying the authenticated user's profile summary
 * and quick navigation back to the live joke feed.
 */
import { Link } from "react-router-dom";
import TopNav from "../components/TopNav";
import { useAuth } from "../context/AuthContext";

export default function Dashboard() {
  const { user } = useAuth();

  return (
    <div className="page-bg">
      <TopNav />
      <div className="jokes-container">
        <div className="joke-card" style={{ padding: "1.75rem" }}>
          <h2 style={{ marginBottom: "0.75rem" }}>Account Dashboard</h2>
          <p style={{ marginBottom: "0.35rem" }}>
            <strong>Name:</strong> {user?.name}
          </p>
          <p style={{ marginBottom: "0.35rem" }}>
            <strong>Email:</strong> {user?.email}
          </p>
          <p style={{ marginBottom: "1.25rem" }}>
            <strong>Role:</strong> {user?.role}
          </p>
          <Link to="/" className="btn-auth btn-logout" style={{ textDecoration: "none" }}>
            Back to Joke Feed
          </Link>
        </div>
      </div>
    </div>
  );
}
