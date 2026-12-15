import "dotenv/config";
import { z } from "zod";

const EnvSchema = z.object({
  PORT: z.coerce.number().default(4000),
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  CORS_ORIGINS: z.string().default("http://localhost:3000"),
  CLAUDE_MODEL: z.string().default("claude-opus-5-5"),
  CLAUDE_EFFORT: z.enum(["low", "medium", "high", "xhigh", "max"]).default("medium"),
  CLAUDE_MAX_TOKENS: z.coerce.number().int().positive().default(16000),
  OTENGA_API_KEY: z.string().optional(),
});

export const config = EnvSchema.parse(process.env);

export const SYSTEM_PROMPT =
  "You are Otenga AI, a helpful, accurate and friendly assistant. " +
  "Answer clearly and concisely. If you are unsure, say so.";
