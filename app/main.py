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
from app.routes.alerts import router as alerts_router
from app.routes.analyses import ai_router
from app.routes.analyses import router as analyses_router
from app.routes.chat import router as chat_router
from app.routes.farm_data import ingest_router
from app.routes.farm_data import router as farm_data_router
from app.routes.farms import router as farms_router
from app.routes.predictions import public as predictions_public
from app.routes.predictions import router as predictions_router
from app.routes.sms import router as sms_router
from app.routes.soil import router as soil_router
from app.routes.climate import router as climate_router
from app.routes.satellite import router as satellite_router

logging.basicConfig(level=logging.INFO)


def _fail_interrupted_analyses() -> None:
    """Analyses that were running when the server stopped will never finish."""
    from sqlalchemy import update

    from app.database import SessionLocal
    from app.models import Analysis

    with SessionLocal() as db:
        db.execute(update(Analysis).where(Analysis.status.in_(["pending", "running"]))
                   .values(status="failed", error="Interrupted by a server restart; please run it again"))
        db.commit()


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    _fail_interrupted_analyses()
    scheduler = None
    s = get_settings()
    if s.alerts_enabled and s.environment != "test":
        import asyncio

        from app.services.scheduler import daily_alerts_loop

        scheduler = asyncio.create_task(daily_alerts_loop())
    yield
    if scheduler:
        scheduler.cancel()
    await close_client()


settings = get_settings()
app = FastAPI(title="Otenga AI Backend", version="0.7.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_origin_regex=settings.cors_origin_regex,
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
app.include_router(soil_router)
app.include_router(farms_router)
app.include_router(farm_data_router)
app.include_router(ingest_router)
app.include_router(analyses_router)
app.include_router(ai_router)
app.include_router(sms_router)
app.include_router(predictions_router)
app.include_router(predictions_public)
app.include_router(alerts_router)
