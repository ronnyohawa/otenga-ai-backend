import type { Tone } from "@/components/StatusPill";

export const SMS_TONE: Record<string, Tone> = {
  sent: "watch",
  delivered: "healthy",
  failed: "problem",
  queued: "neutral",
};
export const STATUS_TONE: Record<string, Tone> = {
  good: "healthy",
  watch: "watch",
  action_needed: "problem",
};
export const RISK_TONE: Record<string, Tone> = { low: "healthy", medium: "watch", high: "problem" };
export const RATING_TONE: Record<string, Tone> = {
  "very suitable": "healthy",
  suitable: "healthy",
  marginal: "watch",
  "not suitable": "problem",
};
