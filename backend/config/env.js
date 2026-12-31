/**
 * Centralized environment configuration for the JokeBox backend.
 * Loads `.env` once and exports typed, validated configuration constants
 * so modules never read `process.env` inconsistently.
 */
import dotenv from "dotenv";

dotenv.config();

const parseAllowedOrigins = () => {
  const origins = ["http://localhost:5173", "http://127.0.0.1:5173", /\.vercel\.app$/];
  if (process.env.CLIENT_URL) {
    origins.push(process.env.CLIENT_URL.replace(/\/$/, ""));
  }
  return origins;
};

export const env = {
  nodeEnv: process.env.NODE_ENV || "development",
  port: Number(process.env.PORT) || 5000,
  databaseUrl: process.env.DATABASE_URL,
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "7d",
  clientUrl: process.env.CLIENT_URL || "http://localhost:5173",
  allowedOrigins: parseAllowedOrigins(),
  resendApiKey: process.env.RESEND_API_KEY,
  emailFrom: process.env.EMAIL_FROM || "JokeBox <onboarding@resend.dev>",
};
