"""Predictions for a farm: disease/pest risk, crop recommendations, and outbreak reports."""

from datetime import date, datetime, timezone
from typing import Annotated, Any, Literal

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Response, status
from pydantic import BaseModel, ConfigDict, Field, field_serializer, field_validator
from sqlalchemy import select

from app.config import get_settings
from app.database import SessionLocal
from app.models import Crop, FarmFile, OutbreakReport
from app.routes.deps import DB, OwnedFarm
from app.routes.farms import _utc
from app.security import get_current_user
from app.services import crop_advice, crops, disease, outbreaks, sms

router = APIRouter(prefix="/api/farms", tags=["predictions"])
public = APIRouter(tags=["predictions"], dependencies=[Depends(get_current_user)])


def _farm_crops(db: DB, farm_id: str) -> list[str]:
    return list(db.scalars(select(Crop.crop).where(Crop.farm_id == farm_id, Crop.status.in_(["planned", "growing"]))))


# ---------- Disease & pest risk ----------

@router.get("/{farm_id}/disease-risk")
async def disease_risk(
    farm: OwnedFarm, db: DB,
    crops_: Annotated[str | None, Query(alias="crops", description="Comma-separated crops; default: the farm's crops")] = None,
) -> dict[str, Any]:
    """Which diseases and pests the next 7 days' weather favours, plus farmer reports nearby."""
    names = [c.strip() for c in crops_.split(",") if c.strip()] if crops_ else _farm_crops(db, farm.id)
    if not names:
        raise HTTPException(422, "No crops: add crops to the farm or pass ?crops=maize,potato")
    near = outbreaks.nearby(db, farm.latitude, farm.longitude, radius_km=30, days=30, exclude_farm_id=farm.id)
    result = await disease.risks(farm.latitude, farm.longitude, names, near)
    result["nearby_outbreaks"] = outbreaks.summarize(near)
    return result


# ---------- Crop recommendations ----------

@router.get("/{farm_id}/crop-recommendations")
async def crop_recommendations(
    farm: OwnedFarm, db: DB,
    planting_month: Annotated[str | None, Query(pattern=r"^\d{4}-\d{2}$", description="YYYY-MM; default this month")] = None,
    limit: Annotated[int, Query(ge=1, le=40)] = 10,
) -> dict[str, Any]:
    """Crops ranked by how well they suit this farm's soil and expected climate."""
    planting = None
    if planting_month:
        try:
            planting = date.fromisoformat(planting_month + "-01")
        except ValueError:
            raise HTTPException(422, "planting_month must be YYYY-MM")
    return await crop_advice.for_farm(db, farm, planting, limit)


@public.get("/api/crops")
def crop_requirements() -> dict[str, Any]:
    """The crops the recommender knows, with their temperature, rainfall and soil needs."""
    keep = ("crop", "scientific_name", "topmn", "topmx", "tmin", "tmax", "ropmn", "ropmx", "rmin", "rmax",
            "phopmn", "phopmx", "phmin", "phmax", "altmx", "textr")
    return {
        "crops": [{k: c[k] for k in keep} | {"type": "perennial" if crops.is_perennial(c) else "seasonal",
                                             "growing_days": crops.cycle_days(c)} for c in crops.crop_table()],
        "source": crops.SOURCE,
    }


# ---------- Outbreak reports ----------

class OutbreakIn(BaseModel):
    crop: str = Field(min_length=1, max_length=100)
    problem: str = Field(min_length=1, max_length=200, description="e.g. 'Fall armyworm' or an id from /api/outbreaks/problems")
    category: Literal["pest", "disease", "other"] | None = None
    severity: Literal["low", "medium", "high"] = "medium"
    affected_pct: float | None = Field(default=None, ge=0, le=100, description="Share of the crop affected, %")
    observed_on: date | None = None
    notes: str | None = Field(default=None, max_length=2000)
    photo_file_id: str | None = Field(default=None, description="An uploaded photo of the problem")

    @field_validator("observed_on")
    @classmethod
    def not_future(cls, v: date | None) -> date | None:
        if v and v > datetime.now(timezone.utc).date():
            raise ValueError("observed_on cannot be in the future")
        return v


class OutbreakOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    farm_id: str
    crop: str
    category: str
    problem: str
    problem_id: str | None
    severity: str
    affected_pct: float | None
    observed_on: date
    notes: str | None
    photo_file_id: str | None
    created_at: datetime

    @field_serializer("created_at")
    def ser_ts(self, v: datetime) -> str:
        return _utc(v)


async def _alert_in_background(report_id: str) -> None:
    with SessionLocal() as db:
        report = db.get(OutbreakReport, report_id)
        if report:
            await outbreaks.alert_neighbours(db, report, get_settings().outbreak_alert_radius_km)


@router.post("/{farm_id}/outbreaks", response_model=OutbreakOut, status_code=status.HTTP_201_CREATED)
def report_outbreak(body: OutbreakIn, farm: OwnedFarm, db: DB, tasks: BackgroundTasks) -> OutbreakReport:
    """Report a pest or disease seen on the farm. Nearby farmers see it (without your name or exact location)."""
    if body.photo_file_id:
        f = db.get(FarmFile, body.photo_file_id)
        if f is None or f.farm_id != farm.id or f.kind != "photo":
            raise HTTPException(422, "photo_file_id must be a photo uploaded to this farm")
    rule = disease.find_rule(body.problem)
    report = OutbreakReport(
        user_id=farm.owner_id, farm_id=farm.id, crop=body.crop.strip(), problem=rule.name if rule else body.problem.strip(),
        problem_id=rule.id if rule else None, category=body.category or (rule.kind if rule else "other"),
        severity=body.severity, affected_pct=body.affected_pct, notes=body.notes, photo_file_id=body.photo_file_id,
        latitude=farm.latitude, longitude=farm.longitude,
        observed_on=body.observed_on or datetime.now(timezone.utc).date(),
    )
    db.add(report)
    db.commit()
    s = get_settings()
    if s.outbreak_sms_alerts and sms.is_configured() and report.severity in ("medium", "high"):
        tasks.add_task(_alert_in_background, report.id)
    return report


@router.get("/{farm_id}/outbreaks", response_model=list[OutbreakOut])
def list_outbreaks(farm: OwnedFarm, db: DB) -> list[OutbreakReport]:
    """Reports made for this farm, newest first."""
    return list(db.scalars(select(OutbreakReport).where(OutbreakReport.farm_id == farm.id)
                           .order_by(OutbreakReport.observed_on.desc(), OutbreakReport.created_at.desc())))


@router.delete("/{farm_id}/outbreaks/{report_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_outbreak(report_id: str, farm: OwnedFarm, db: DB) -> Response:
    r = db.get(OutbreakReport, report_id)
    if r is None or r.farm_id != farm.id:
        raise HTTPException(404, "Report not found")
    db.delete(r)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@public.get("/api/outbreaks/nearby")
def outbreaks_nearby(
    db: DB,
    lat: Annotated[float, Query(ge=-90, le=90)],
    lon: Annotated[float, Query(ge=-180, le=180)],
    radius_km: Annotated[float, Query(gt=0, le=200)] = 30,
    days: Annotated[int, Query(ge=1, le=365)] = 30,
) -> dict[str, Any]:
    """Pest and disease reports from farmers nearby. Locations are rounded to about 5 km."""
    reports = outbreaks.nearby(db, lat, lon, radius_km, days)
    return {"radius_km": radius_km, "days": days, "summary": outbreaks.summarize(reports), "reports": reports}


@public.get("/api/outbreaks/problems")
def known_problems() -> dict[str, Any]:
    """Problems the risk model knows, for a pick-list in the report form (free text is also accepted)."""
    return {"problems": [{"id": r.id, "name": r.name, "type": r.kind, "crops": list(r.crops)} for r in disease.RULES]}
