import base64
from datetime import datetime
from typing import Annotated, Any

import httpx
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Response, status
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.ai.runner import run_analysis
from app.config import get_settings
from app.models import Analysis, SmsMessage
from app.routes.deps import DB, OwnedFarm
from app.routes.farms import _utc
from app.security import get_current_user
from app.services import sms, storage
from app.services.analysis_sms import send_for_analysis

router = APIRouter(prefix="/api/farms", tags=["analysis"])
ai_router = APIRouter(prefix="/api/ai", tags=["analysis"], dependencies=[Depends(get_current_user)])


class AnalysisIn(BaseModel):
    question: str | None = Field(default=None, max_length=1000,
                                 description="Optional question, e.g. 'Should I plant beans next week?'")


def _image_url(a: Analysis, index: int) -> str:
    return f"/api/farms/{a.farm_id}/analyses/{a.id}/images/{index}"


def _out(a: Analysis, embed: bool = False, full: bool = True) -> dict[str, Any]:
    report = a.report or {}
    out: dict[str, Any] = {
        "id": a.id,
        "farm_id": a.farm_id,
        "status": a.status,
        "question": a.question,
        "headline": report.get("headline"),
        "overall_status": report.get("overall_status"),
        "provider": a.provider,
        "model": a.model,
        "error": a.error,
        "created_at": _utc(a.created_at),
        "completed_at": _utc(a.completed_at) if a.completed_at else None,
    }
    if not full:
        return out
    images = []
    for img in a.images or []:
        item = {k: img[k] for k in ("index", "kind", "title", "caption", "layer", "date")}
        item["url"] = _image_url(a, img["index"])
        if embed:
            try:
                item["data_url"] = "data:image/jpeg;base64," + base64.b64encode(storage.read(img["path"])).decode()
            except OSError:
                item["data_url"] = None
        images.append(item)
    from sqlalchemy.orm import object_session

    db = object_session(a)
    last = db.scalars(select(SmsMessage).where(SmsMessage.analysis_id == a.id)
                      .order_by(SmsMessage.created_at.desc()).limit(1)).first() if db else None
    out["sms"] = None if last is None else {
        "id": last.id, "to": last.to, "status": last.status, "error": last.error, "sent_at": _utc(last.created_at),
    }
    out["report"] = a.report
    out["images"] = images
    out["data_gaps"] = (a.inputs or {}).get("data_gaps", [])
    return out


@router.post("/{farm_id}/analyses", status_code=status.HTTP_202_ACCEPTED)
def start_analysis(body: AnalysisIn, farm: OwnedFarm, db: DB, tasks: BackgroundTasks) -> dict[str, Any]:
    """Start an AI analysis of the farm. It runs in the background: poll GET .../analyses/{id}."""
    busy = db.scalars(select(Analysis.id).where(
        Analysis.farm_id == farm.id, Analysis.status.in_(["pending", "running"]))).first()
    if busy:
        raise HTTPException(409, f"An analysis is already running for this farm (id {busy})")
    a = Analysis(farm_id=farm.id, question=(body.question or "").strip() or None, status="pending")
    db.add(a)
    db.commit()
    tasks.add_task(run_analysis, a.id)
    return _out(a, full=False)


@router.get("/{farm_id}/analyses")
def list_analyses(farm: OwnedFarm, db: DB) -> list[dict[str, Any]]:
    """Past analyses, newest first (without the full report)."""
    rows = db.scalars(select(Analysis).where(Analysis.farm_id == farm.id).order_by(Analysis.created_at.desc()))
    return [_out(a, full=False) for a in rows]


def _owned_analysis(db: DB, analysis_id: str, farm_id: str) -> Analysis:
    a = db.get(Analysis, analysis_id)
    if a is None or a.farm_id != farm_id:
        raise HTTPException(404, "Analysis not found")
    return a


@router.get("/{farm_id}/analyses/{analysis_id}")
def get_analysis(
    analysis_id: str,
    farm: OwnedFarm,
    db: DB,
    embed_images: Annotated[bool, Query(description="Include images inline as data URLs")] = False,
) -> dict[str, Any]:
    return _out(_owned_analysis(db, analysis_id, farm.id), embed=embed_images)


@router.get("/{farm_id}/analyses/{analysis_id}/images/{index}")
def get_analysis_image(analysis_id: str, index: int, farm: OwnedFarm, db: DB) -> Response:
    a = _owned_analysis(db, analysis_id, farm.id)
    img = next((i for i in a.images or [] if i["index"] == index), None)
    if img is None:
        raise HTTPException(404, "Image not found")
    try:
        data = storage.read(img["path"])
    except OSError:
        raise HTTPException(404, "Image file missing")
    return Response(content=data, media_type=img["content_type"], headers={"Cache-Control": "private, max-age=86400"})


@router.delete("/{farm_id}/analyses/{analysis_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_analysis(analysis_id: str, farm: OwnedFarm, db: DB) -> Response:
    a = _owned_analysis(db, analysis_id, farm.id)
    if a.status in ("pending", "running"):
        raise HTTPException(409, "Wait for the analysis to finish before deleting it")
    for img in a.images or []:
        storage.delete(img["path"])
    db.delete(a)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


class SendSmsIn(BaseModel):
    phone_number: str | None = Field(default=None, description="Send to this number instead of the account's")


@router.post("/{farm_id}/analyses/{analysis_id}/sms")
async def send_analysis_sms(analysis_id: str, body: SendSmsIn, farm: OwnedFarm, db: DB) -> dict[str, Any]:
    """Text this analysis to the farmer (or another number). Can be used to resend."""
    a = _owned_analysis(db, analysis_id, farm.id)
    if a.status != "completed":
        raise HTTPException(409, "The analysis has not finished yet")
    if not sms.is_configured():
        raise HTTPException(503, "SMS is not configured on the server")
    to = None
    if body.phone_number:
        try:
            to = sms.normalize_phone(body.phone_number)
        except ValueError as err:
            raise HTTPException(422, str(err))
    try:
        msg = await send_for_analysis(db, a, to)
    except sms.SmsError as err:
        raise HTTPException(422, str(err))
    from app.routes.sms import SmsOut

    result = SmsOut.model_validate(msg).model_dump(mode="json")
    if msg.status == "failed":
        raise HTTPException(502, {"message": "The SMS could not be sent", "sms": result})
    return result


@ai_router.get("/status")
async def ai_status() -> dict[str, Any]:
    """Which AI model analyses use, and whether it is ready."""
    s = get_settings()
    if s.analysis_provider == "claude":
        from app.claude import is_configured

        ready = is_configured()
        return {"provider": "claude", "model": "claude-opus-5-5", "ready": ready,
                "detail": None if ready else "ANTHROPIC_API_KEY is not set"}
    try:
        async with httpx.AsyncClient(timeout=5) as client:
            tags = (await client.get(f"{s.ollama_base_url.rstrip('/')}/api/tags")).json()
        names = {m.get("name") for m in tags.get("models", [])}
        installed = s.analysis_model in names or f"{s.analysis_model}:latest" in names
        return {"provider": "ollama", "model": s.analysis_model, "ready": installed,
                "detail": None if installed else f"Model not installed. Run: ollama pull {s.analysis_model}"}
    except (httpx.HTTPError, ValueError):
        return {"provider": "ollama", "model": s.analysis_model, "ready": False,
                "detail": f"Ollama is not reachable at {s.ollama_base_url}"}
