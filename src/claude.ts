import Anthropic from "@anthropic-ai/sdk";
import { config, SYSTEM_PROMPT } from "./config.js";

// Reads ANTHROPIC_API_KEY (or an `ant auth login` profile) from the environment.
export const anthropic = new Anthropic();

export type ChatMessage = Anthropic.MessageParam;

/** Shared request params for every chat call. */
export function chatParams(messages: ChatMessage[], system?: string) {
  return {
    model: config.CLAUDE_MODEL,
    max_tokens: config.CLAUDE_MAX_TOKENS,
    system: system ?? SYSTEM_PROMPT,
    thinking: { type: "adaptive" as const },
    output_config: { effort: config.CLAUDE_EFFORT },
    // If the model declines on safety grounds, the API retries on a fallback model.
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default" as const,
    messages,
  };
}
