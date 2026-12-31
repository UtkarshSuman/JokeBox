/**
 * UI formatting utilities for avatars, deterministic colors, and relative timestamps.
 * Keeps presentation logic clean and reusable across JokeBox components.
 */

const AVATAR_PALETTE = [
  "linear-gradient(135deg, #e07a2f 0%, #c85a17 100%)",
  "linear-gradient(135deg, #3a9a6e 0%, #26704e 100%)",
  "linear-gradient(135deg, #5c6ac4 0%, #3f4b9e 100%)",
  "linear-gradient(135deg, #d64c6b 0%, #a82c49 100%)",
  "linear-gradient(135deg, #d99126 0%, #a86a10 100%)",
  "linear-gradient(135deg, #2b8a9c 0%, #1c6270 100%)",
];

export const getInitials = (name = "?") => {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
};

export const getAvatarColor = (name = "") => {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) % AVATAR_PALETTE.length;
  }
  return AVATAR_PALETTE[Math.abs(hash)];
};

export const getRelativeTime = (dateInput) => {
  if (!dateInput) return "";
  const time = new Date(dateInput).getTime();
  if (Number.isNaN(time)) return "";

  const diffSec = Math.floor((Date.now() - time) / 1000);
  if (diffSec < 45) return "just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 7) return `${diffDays}d ago`;

  return new Date(time).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
};
