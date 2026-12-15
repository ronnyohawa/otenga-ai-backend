from typing import Any

import anthropic

from app.config import SYSTEM_PROMPT, get_settings

# Reads ANTHROPIC_API_KEY (or an `ant auth login` profile) from the environment.
client = anthropic.AsyncAnthropic()


def chat_params(messages: list[dict[str, Any]], system: str | None = None) -> dict[str, Any]:
    """Shared request params for every chat call."""
    s = get_settings()
    return {
        "model": s.claude_model,
        "max_tokens": s.claude_max_tokens,
        "system": system or SYSTEM_PROMPT,
        "thinking": {"type": "adaptive"},
        "output_config": {"effort": s.claude_effort},
        # If the model declines on safety grounds, the API retries on a fallback model.
        "betas": ["server-side-fallback-2026-07-01"],
        "fallbacks": "default",
        "messages": messages,
    }
