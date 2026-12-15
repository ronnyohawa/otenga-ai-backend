import logging
from datetime import datetime, timezone

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.routes.chat import router as chat_router

logging.basicConfig(level=logging.INFO)

settings = get_settings()
app = FastAPI(title="Otenga AI Backend", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health", tags=["system"])
async def health() -> dict:
    return {
        "status": "ok",
        "service": "otenga-ai-backend",
        "time": datetime.now(timezone.utc).isoformat(),
    }


app.include_router(chat_router)
