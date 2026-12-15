from fastapi import Header, HTTPException, status

from app.config import get_settings


async def require_api_key(authorization: str | None = Header(default=None)) -> None:
    """If OTENGA_API_KEY is set, require 'Authorization: Bearer <key>'."""
    key = get_settings().otenga_api_key
    if not key:
        return
    if authorization != f"Bearer {key}":
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Unauthorized")
