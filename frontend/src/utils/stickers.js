/**
 * Shared sticker definitions and encode/parse helpers for real-time comment reactions.
 * Stickers are stored as lightweight tokens (`[STICKER:emoji:label]`) so they persist
 * cleanly in PostgreSQL and the JSON fallback store with no schema changes.
 */

export const STICKERS = [
  { emoji: "😂", label: "Classic Laugh" },
  { emoji: "🤣", label: "ROFL" },
  { emoji: "💀", label: "Dead" },
  { emoji: "🔥", label: "Fire" },
  { emoji: "👏", label: "Bravo" },
  { emoji: "😭", label: "Crying" },
  { emoji: "🤯", label: "Mind Blown" },
  { emoji: "😎", label: "Smooth" },
  { emoji: "🫠", label: "Melting" },
  { emoji: "🤡", label: "Goofy" },
  { emoji: "🍿", label: "Popcorn" },
  { emoji: "🎤", label: "Mic Drop" },
];

const STICKER_REGEX = /^\[STICKER:([^:]+):([^\]]+)\]$/;

export const encodeSticker = (sticker) => `[STICKER:${sticker.emoji}:${sticker.label}]`;

export const parseSticker = (text) => {
  const match = String(text || "").trim().match(STICKER_REGEX);
  if (!match) return null;
  return { emoji: match[1], label: match[2] };
};
