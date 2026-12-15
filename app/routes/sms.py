import hmac
import logging
from datetime import datetime
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, ConfigDict, field_serializer
from sqlalchemy import select

from app.config import get_settings
from app.models import SmsMessage
from app.routes.deps import DB
from app.routes.farms import _utc
from app.security import CurrentUser, get_current_user
from app.services import sms

log = logging.getLogger("otenga.sms")
router = APIRouter(prefix="/api/sms", tags=["sms"])


class SmsOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    farm_id: str | None
    analysis_id: str | None
    to: str
    body: str
    segments: int
    status: str
    provider_status: str | None
    cost: str | None
    error: str | None
    created_at: datetime
    updated_at: datetime

    @field_serializer("created_at", "updated_at")
    def ser_ts(self, v: datetime) -> str:
        return _utc(v)


@router.get("/status", dependencies=[Depends(get_current_user)])
def sms_status() -> dict[str, Any]:
    """Whether SMS sending is set up."""
    s = get_settings()
    ok = sms.is_configured()
    return {
        "provider": "africastalking",
        "ready": ok,
        "environment": ("sandbox" if s.at_username == "sandbox" else "production") if ok else None,
        "auto_send_analysis": s.sms_send_analysis,
        "detail": None if ok else "Set AT_USERNAME and AT_API_KEY",
    }


@router.get("/messages", response_model=list[SmsOut])
def list_messages(
    user: CurrentUser, db: DB, limit: Annotated[int, Query(ge=1, le=200)] = 50
) -> list[SmsMessage]:
    """SMS sent to the logged-in user, newest first."""
    q = select(SmsMessage).where(SmsMessage.user_id == user.id).order_by(SmsMessage.created_at.desc()).limit(limit)
    return list(db.scalars(q))


@router.post("/delivery-reports", include_in_schema=False)
async def delivery_report(request: Request, db: DB, token: str = "") -> dict[str, str]:
    """Africa's Talking calls this when a message is delivered or fails.

    Set the callback URL in the Africa's Talking dashboard to
    https://<your-server>/api/sms/delivery-reports?token=<SMS_CALLBACK_TOKEN>
    """
    expected = get_settings().sms_callback_token
    if not expected or not hmac.compare_digest(token, expected):
        raise HTTPException(403, "Forbidden")
    if "json" in request.headers.get("content-type", ""):
        data = await request.json()
    else:
        data = dict(await request.form())
    message_id = str(data.get("id") or "")
    provider_status = str(data.get("status") or "")
    msg = db.scalars(select(SmsMessage).where(SmsMessage.provider_message_id == message_id)).first() if message_id else None
    if msg is None:
        log.info("Delivery report for unknown message %r: %s", message_id, provider_status)
        return {"result": "ignored"}  # still 200, so Africa's Talking doesn't retry
    msg.provider_status = provider_status
    msg.status = sms.DELIVERY_STATUS.get(provider_status, msg.status)
    if data.get("failureReason"):
        msg.error = str(data["failureReason"])
    db.commit()
    return {"result": "ok"}
