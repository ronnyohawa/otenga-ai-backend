"""AI model backends for farm analysis.

- "ollama": an open model (default Qwen3-VL) served by Ollama, locally or on a GPU server.
- "claude": Anthropic's Claude, if ANTHROPIC_API_KEY is set.
"""

import asyncio
import base64
import json

import httpx
from pydantic import ValidationError

from app.ai.report import FarmReport
from app.config import get_settings


class AnalysisModelError(Exception):
    """The model could not produce a report (not running, timed out, invalid output)."""


_ollama_lock = asyncio.Semaphore(1)  # a local model handles one analysis at a time


async def run_model(system: str, prompt: str, images: list[bytes]) -> tuple[FarmReport, str, str]:
    """Return (report, provider, model)."""
    s = get_settings()
    if s.analysis_provider == "claude":
        return await _claude(system, prompt, images), "claude", "claude-opus-5-5"
    return await _ollama(system, prompt, images), "ollama", s.analysis_model


async def _ollama(system: str, prompt: str, images: list[bytes]) -> FarmReport:
    s = get_settings()
    body = {
        "model": s.analysis_model,
        "stream": False,
        "format": FarmReport.model_json_schema(),  # constrain output to the report structure
        "options": {"temperature": 0.2, "num_ctx": 16384},
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": prompt, "images": [base64.b64encode(i).decode() for i in images]},
        ],
    }
    url = f"{s.ollama_base_url.rstrip('/')}/api/chat"
    async with _ollama_lock:
        try:
            async with httpx.AsyncClient(timeout=httpx.Timeout(s.analysis_timeout_s, connect=5)) as client:
                res = await client.post(url, json=body)
        except httpx.ConnectError as err:
            raise AnalysisModelError(
                f"Cannot reach the AI model server at {s.ollama_base_url}. Is Ollama running?"
            ) from err
        except httpx.TimeoutException as err:
            raise AnalysisModelError(f"The AI model took longer than {s.analysis_timeout_s} s") from err
    if res.status_code == 404:
        raise AnalysisModelError(f"Model '{s.analysis_model}' is not installed. Run: ollama pull {s.analysis_model}")
    if res.status_code >= 400:
        raise AnalysisModelError(f"AI model server error {res.status_code}: {res.text[:300]}")
    content = res.json().get("message", {}).get("content", "")
    try:
        return FarmReport.model_validate_json(content)
    except ValidationError as err:
        raise AnalysisModelError(f"The model returned an invalid report: {str(err)[:300]}") from err


async def _claude(system: str, prompt: str, images: list[bytes]) -> FarmReport:
    from app.claude import client, is_configured

    if not is_configured():
        raise AnalysisModelError("ANTHROPIC_API_KEY is not set")
    content: list[dict] = [
        {"type": "image", "source": {"type": "base64", "media_type": "image/jpeg", "data": base64.b64encode(i).decode()}}
        for i in images
    ]
    content.append({"type": "text", "text": prompt})
    import anthropic

    try:
        res = await client.beta.messages.parse(
            model="claude-opus-5-5",
            max_tokens=16000,
            system=system,
            thinking={"type": "adaptive"},
            output_config={"effort": "medium"},
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",
            output_format=FarmReport,
            messages=[{"role": "user", "content": content}],
        )
    except anthropic.APIError as err:
        raise AnalysisModelError(f"Claude API error: {err}") from err
    if res.stop_reason == "refusal" or res.parsed_output is None:
        raise AnalysisModelError(f"Claude did not return a report (stop_reason={res.stop_reason})")
    return res.parsed_output


def dumps(obj) -> str:
    return json.dumps(obj, ensure_ascii=False, default=str, separators=(",", ":"))
