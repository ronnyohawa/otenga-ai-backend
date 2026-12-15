import logging
from contextlib import asynccontextmanager
from datetime import datetime, timezone

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.config import get_settings
from app.database import init_db
from app.http import UpstreamError, close_client
from app.routes.auth import router as auth_router
from app.routes.chat import router as chat_router
from app.routes.climate import router as climate_router
from app.routes.satellite import router as satellite_router

logging.basicConfig(level=logging.INFO)


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    yield
    await close_client()


settings = get_settings()
app = FastAPI(title="Otenga AI Backend", version="0.3.0", lifespan=lifespan)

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


log = logging.getLogger("otenga")


@app.exception_handler(UpstreamError)
async def upstream_error(_: Request, err: UpstreamError) -> JSONResponse:
    log.error("Upstream error: %s", err)
    if err.timeout:
        return JSONResponse(status_code=504, content={"detail": f"{err.provider} took too long to respond"})
    return JSONResponse(status_code=502, content={"detail": f"{err.provider} is unavailable, try again shortly"})


app.include_router(auth_router)
app.include_router(chat_router)
app.include_router(climate_router)
app.include_router(satellite_router)
