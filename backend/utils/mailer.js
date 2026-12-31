/**
 * Non-blocking transactional email utility powered by the Resend API.
 * Lazily initializes the client, gracefully skips when unconfigured,
 * and escapes HTML to prevent injection in notification emails.
 */
import { Resend } from "resend";
import { env } from "../config/env.js";

let resendClient = null;

const getResendClient = () => {
  if (!env.resendApiKey) return null;
  if (!resendClient) {
    resendClient = new Resend(env.resendApiKey);
  }
  return resendClient;
};

const escapeHtml = (value = "") =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

export const sendCommentEmail = async ({ to, name, commenterName, content, comment }) => {
  const resend = getResendClient();

  if (!resend || !to) {
    return;
  }

  try {
    await resend.emails.send({
      from: env.emailFrom,
      to,
      subject: "New comment on your JokeBox joke",
      html: `
        <div style="font-family: Arial, sans-serif; color: #1a1612; line-height: 1.6;">
          <h3 style="margin-bottom: 8px;">Hey ${escapeHtml(name)}!</h3>
          <p><strong>${escapeHtml(commenterName)}</strong> commented on your joke:</p>
          <blockquote style="margin: 12px 0; padding: 10px 14px; border-left: 3px solid #e07a2f; background: #faf7f2;">
            ${escapeHtml(content)}
          </blockquote>
          <p><strong>Comment:</strong> ${escapeHtml(comment)}</p>
        </div>
      `,
    });
  } catch (err) {
    console.error("Resend email error:", err.message);
  }
};
