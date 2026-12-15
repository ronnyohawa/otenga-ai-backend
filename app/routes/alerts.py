import hmac
from datetime import date, datetime
from typing import Annotated, Any

from fastapi import APIRouter, Header, HTTPException, Query
from pydantic import BaseModel, ConfigDict, field_serializer
from sqlalchemy import select

from app.config import get_settings
from app.models import FarmAlert, SmsMessage
from app.routes.deps import DB, OwnedFarm
from app.routes.farms import _utc
from app.security import CurrentUser
from app.services import alerts

router = APIRouter(tags=["alerts"])


class AlertOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    farm_id: str
    kind: str
    severity: str
    title: str
    message: str
    starts_on: date | None
    ends_on: date | None
    sms_status: str | None = None
    created_at: datetime

    @field_serializer("created_at")
    def ser_ts(self, v: datetime) -> str:
        return _utc(v)


@router.get("/api/alerts", response_model=list[AlertOut])
def list_alerts(
    user: CurrentUser, db: DB,
    farm_id: str | None = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
) -> list[dict[str, Any]]:
    """The user's alerts, newest first (each alert appears here even when no SMS was sent)."""
    q = select(FarmAlert).where(FarmAlert.user_id == user.id)
    if farm_id:
        q = q.where(FarmAlert.farm_id == farm_id)
    rows = db.scalars(q.order_by(FarmAlert.created_at.desc()).limit(limit)).all()
    sms_ids = {a.sms_message_id for a in rows if a.sms_message_id}
    status = dict(db.execute(select(SmsMessage.id, SmsMessage.status).where(SmsMessage.id.in_(sms_ids))).all()) if sms_ids else {}
    return [AlertOut.model_validate(a).model_dump() | {"sms_status": status.get(a.sms_message_id)} for a in rows]


@router.get("/api/farms/{farm_id}/alerts/preview")
async def preview_alerts(farm: OwnedFarm, db: DB) -> dict[str, Any]:
    """What today's check would raise for this farm. Nothing is saved or sent."""
    return await alerts.preview(db, farm)


@router.post("/api/alerts/run", include_in_schema=False)
async def run_alerts(db: DB, force: bool = False, x_alerts_token: Annotated[str | None, Header()] = None) -> dict[str, Any]:
    """Run the daily check now. For a cron job or an operator, with the ALERTS_RUN_TOKEN header."""
    expected = get_settings().alerts_run_token
    if not expected or not x_alerts_token or not hmac.compare_digest(x_alerts_token, expected):
        raise HTTPException(403, "Forbidden")
    return await alerts.run_all(db, force=force)
