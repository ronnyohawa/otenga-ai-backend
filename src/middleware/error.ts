import type { Request, Response, NextFunction } from "express";
import Anthropic from "@anthropic-ai/sdk";
import { ZodError } from "zod";

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ZodError) {
    return res.status(400).json({ error: "Invalid request", details: err.issues });
  }
  if (err instanceof Anthropic.RateLimitError) {
    return res.status(429).json({ error: "AI provider rate limit reached, try again shortly" });
  }
  if (err instanceof Anthropic.AuthenticationError) {
    console.error("Anthropic auth failed — check ANTHROPIC_API_KEY");
    return res.status(502).json({ error: "AI provider authentication failed" });
  }
  if (err instanceof Anthropic.APIError) {
    console.error("Anthropic API error:", err.status, err.message);
    return res.status(502).json({ error: "AI provider error" });
  }
  console.error(err);
  res.status(500).json({ error: "Internal server error" });
}
