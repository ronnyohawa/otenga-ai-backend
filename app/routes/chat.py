import json
import logging
from typing import Literal

import anthropic
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field, field_validator

from app.claude import chat_params, client, is_configured
from app.security import get_current_user

log = logging.getLogger("otenga.chat")
router = APIRouter(prefix="/api/chat", tags=["chat"], dependencies=[Depends(get_current_user)])


class Message(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=100_000)


class ChatRequest(BaseModel):
    messages: list[Message] = Field(min_length=1)
    system: str | None = Field(default=None, max_length=20_000)

    @field_validator("messages")
    @classmethod
    def last_is_user(cls, v: list[Message]) -> list[Message]:
        if v and v[-1].role != "user":
            raise ValueError("Last message must be from the user")
        return v


class ChatResponse(BaseModel):
    reply: str
    model: str
    stop_reason: str | None
    usage: dict


def _params(body: ChatRequest) -> dict:
    return chat_params([m.model_dump() for m in body.messages], body.system)


def _require_configured() -> None:
    if not is_configured():
        log.error("ANTHROPIC_API_KEY is not set")
        raise HTTPException(503, "AI service is not configured")


def _provider_error(err: anthropic.APIError) -> HTTPException:
    if isinstance(err, anthropic.RateLimitError):
        return HTTPException(429, "AI provider rate limit reached, try again shortly")
    if isinstance(err, anthropic.AuthenticationError):
        log.error("Anthropic auth failed - check ANTHROPIC_API_KEY")
        return HTTPException(502, "AI provider authentication failed")
    log.error("Anthropic API error: %s", err)
    return HTTPException(502, "AI provider error")


@router.post("", response_model=ChatResponse)
async def chat(body: ChatRequest) -> ChatResponse:
    """Return the full reply as JSON."""
    _require_configured()
    try:
        async with client.beta.messages.stream(**_params(body)) as stream:
            message = await stream.get_final_message()
    except anthropic.APIError as err:
        raise _provider_error(err) from err

    if message.stop_reason == "refusal":
        raise HTTPException(422, "The request was declined by the AI model.")

    text = "".join(b.text for b in message.content if b.type == "text")
    return ChatResponse(
        reply=text,
        model=message.model,
        stop_reason=message.stop_reason,
        usage=message.usage.model_dump(),
    )


@router.post("/stream")
async def chat_stream(body: ChatRequest, request: Request) -> StreamingResponse:
    """Stream the reply as Server-Sent Events: `delta`, `done`, `error`."""
    _require_configured()

    def sse(event: str, data: object) -> str:
        return f"event: {event}\ndata: {json.dumps(data)}\n\n"

    async def events():
        try:
            async with client.beta.messages.stream(**_params(body)) as stream:
                async for text in stream.text_stream:
                    if await request.is_disconnected():
                        return
                    yield sse("delta", {"text": text})
                final = await stream.get_final_message()
            yield sse(
                "done",
                {"model": final.model, "stop_reason": final.stop_reason, "usage": final.usage.model_dump()},
            )
        except anthropic.RateLimitError:
            yield sse("error", {"error": "AI provider rate limit reached, try again shortly"})
        except Exception as err:  # never leave the client hanging mid-stream
            log.exception("Stream error: %s", err)
            yield sse("error", {"error": "AI provider error"})

    return StreamingResponse(
        events(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no"},
    )
