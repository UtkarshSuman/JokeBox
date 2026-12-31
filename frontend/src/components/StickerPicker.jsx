/**
 * Interactive sticker picker popover for sending animated reaction stickers
 * inside JokeBox comment threads.
 */
import { STICKERS } from "../utils/stickers";

export default function StickerPicker({ onSelect, disabled }) {
  return (
    <div className="sticker-popover" role="menu" aria-label="Choose a sticker">
      <div className="sticker-popover-header">Send a reaction sticker</div>
      <div className="sticker-grid">
        {STICKERS.map((sticker) => (
          <button
            key={sticker.label}
            type="button"
            className="sticker-option"
            title={sticker.label}
            disabled={disabled}
            onClick={() => onSelect(sticker)}
          >
            <span className="sticker-option-emoji">{sticker.emoji}</span>
            <span className="sticker-option-label">{sticker.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
