"""Farm measurements, uploads and sensors."""

import csv
import io
import re
import secrets
from datetime import date, datetime, timedelta, timezone
from typing import Annotated, Literal

from fastapi import APIRouter, File, Form, Header, HTTPException, Query, Response, UploadFile, status
from fastapi.responses import FileResponse
from PIL import Image, UnidentifiedImageError
from pydantic import BaseModel, ConfigDict, Field, field_serializer, field_validator
from sqlalchemy import func, select

from app.config import get_settings
from app.models import Device, FarmFile, Reading
from app.routes.deps import DB, OwnedFarm
from app.routes.farms import _utc
from app.security import hash_password, verify_password
from app.services import storage

router = APIRouter(prefix="/api/farms", tags=["farm data"])
ingest_router = APIRouter(prefix="/api/ingest", tags=["sensors"])

# ---------- Readings ----------

# Common metrics and their default units. Any snake_case metric name is accepted.
KNOWN_METRICS = {
    "soil_moisture": "%",
    "soil_temperature": "°C",
    "soil_ph": "pH",
    "soil_ec": "dS/m",
    "soil_nitrogen": "mg/kg",
    "soil_phosphorus": "mg/kg",
    "soil_potassium": "mg/kg",
    "air_temperature": "°C",
    "air_humidity": "%",
    "rainfall": "mm",
    "irrigation": "mm",
    "light": "lux",
    "leaf_wetness": "%",
    "wind_speed": "m/s",
}
METRIC_RE = re.compile(r"^[a-z][a-z0-9_]{1,49}$")
MAX_BATCH = 1000


class ReadingIn(BaseModel):
    metric: str = Field(description="e.g. soil_moisture, rainfall, air_temperature")
    value: float
    unit: str | None = Field(default=None, max_length=20)
    recorded_at: datetime | None = Field(default=None, description="ISO 8601; default now")

    @field_validator("metric")
    @classmethod
    def check_metric(cls, v: str) -> str:
        v = v.strip().lower()
        if not METRIC_RE.match(v):
            raise ValueError("metric must be snake_case, e.g. soil_moisture")
        return v


class ReadingsIn(BaseModel):
    readings: list[ReadingIn] = Field(min_length=1, max_length=MAX_BATCH)


class ReadingOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    metric: str
    value: float
    unit: str | None
    recorded_at: datetime
    source: str
    device_id: str | None

    @field_serializer("recorded_at")
    def ser_ts(self, v: datetime) -> str:
        return _utc(v)


class ReadingsCreated(BaseModel):
    created: int


def _as_utc(v: datetime | None) -> datetime:
    if v is None:
        return datetime.now(timezone.utc)
    return v.replace(tzinfo=timezone.utc) if v.tzinfo is None else v.astimezone(timezone.utc)


def _store_readings(db: DB, farm_id: str, items: list[ReadingIn], source: str, device_id: str | None = None) -> int:
    now = datetime.now(timezone.utc)
    for r in items:
        at = _as_utc(r.recorded_at)
        if at > now + timedelta(minutes=5):
            raise HTTPException(422, f"recorded_at {at.isoformat()} is in the future")
        db.add(Reading(
            farm_id=farm_id, metric=r.metric, value=r.value,
            unit=r.unit or KNOWN_METRICS.get(r.metric), recorded_at=at,
            source=source, device_id=device_id,
        ))
    db.commit()
    return len(items)


@router.get("/{farm_id}/readings/metrics")
def known_metrics(farm: OwnedFarm) -> dict:
    """Suggested metric names and their default units."""
    return {"metrics": [{"metric": m, "unit": u} for m, u in KNOWN_METRICS.items()]}


@router.post("/{farm_id}/readings", response_model=ReadingsCreated, status_code=status.HTTP_201_CREATED)
def add_readings(body: ReadingsIn, farm: OwnedFarm, db: DB) -> ReadingsCreated:
    """Add one or more measurements by hand."""
    return ReadingsCreated(created=_store_readings(db, farm.id, body.readings, "manual"))


@router.post("/{farm_id}/readings/csv", response_model=ReadingsCreated, status_code=status.HTTP_201_CREATED)
async def import_readings_csv(farm: OwnedFarm, db: DB, file: UploadFile = File(...)) -> ReadingsCreated:
    """Import measurements from a CSV with columns: metric, value, recorded_at, unit (optional)."""
    raw = await file.read(2 * 1024 * 1024 + 1)
    if len(raw) > 2 * 1024 * 1024:
        raise HTTPException(413, "CSV must be 2 MB or smaller")
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise HTTPException(422, "CSV must be UTF-8 text")
    reader = csv.DictReader(io.StringIO(text))
    cols = {c.strip().lower() for c in (reader.fieldnames or [])}
    if not {"metric", "value"} <= cols:
        raise HTTPException(422, "CSV needs a header row with at least: metric, value (and usually recorded_at)")
    items: list[ReadingIn] = []
    for line_no, row in enumerate(reader, start=2):
        row = {(k or "").strip().lower(): (v or "").strip() for k, v in row.items()}
        try:
            items.append(ReadingIn(
                metric=row["metric"], value=float(row["value"]),
                unit=row.get("unit") or None, recorded_at=row.get("recorded_at") or None,
            ))
        except (ValueError, TypeError) as err:
            raise HTTPException(422, f"Row {line_no}: {str(err).splitlines()[0]}")
        if len(items) > 10_000:
            raise HTTPException(422, "CSV can have at most 10,000 rows")
    if not items:
        raise HTTPException(422, "CSV has no data rows")
    return ReadingsCreated(created=_store_readings(db, farm.id, items, "csv"))


@router.get("/{farm_id}/readings", response_model=list[ReadingOut])
def list_readings(
    farm: OwnedFarm,
    db: DB,
    metric: str | None = None,
    start: Annotated[datetime | None, Query(alias="from")] = None,
    end: Annotated[datetime | None, Query(alias="to")] = None,
    limit: Annotated[int, Query(ge=1, le=5000)] = 500,
) -> list[Reading]:
    """Measurements, newest first."""
    q = select(Reading).where(Reading.farm_id == farm.id)
    if metric:
        q = q.where(Reading.metric == metric.lower())
    if start:
        q = q.where(Reading.recorded_at >= _as_utc(start))
    if end:
        q = q.where(Reading.recorded_at <= _as_utc(end))
    return list(db.scalars(q.order_by(Reading.recorded_at.desc()).limit(limit)))


@router.get("/{farm_id}/readings/summary")
def readings_summary(farm: OwnedFarm, db: DB) -> dict:
    """Per metric: count, latest value and time, min, max and average."""
    rows = db.execute(
        select(Reading.metric, func.count(), func.min(Reading.value), func.max(Reading.value),
               func.avg(Reading.value), func.max(Reading.recorded_at))
        .where(Reading.farm_id == farm.id).group_by(Reading.metric)
    ).all()
    out = []
    for metric, count, vmin, vmax, vavg, last_at in rows:
        latest = db.scalars(
            select(Reading).where(Reading.farm_id == farm.id, Reading.metric == metric)
            .order_by(Reading.recorded_at.desc()).limit(1)
        ).first()
        out.append({
            "metric": metric, "unit": latest.unit if latest else None, "count": count,
            "latest_value": latest.value if latest else None, "latest_at": _utc(last_at),
            "min": vmin, "max": vmax, "avg": round(vavg, 3),
        })
    return {"metrics": sorted(out, key=lambda m: m["metric"])}


@router.delete("/{farm_id}/readings/{reading_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_reading(reading_id: str, farm: OwnedFarm, db: DB) -> Response:
    r = db.get(Reading, reading_id)
    if r is None or r.farm_id != farm.id:
        raise HTTPException(404, "Reading not found")
    db.delete(r)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ---------- Files ----------

IMAGE_TYPES = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp"}
OTHER_TYPES = {"application/pdf": (".pdf", "document"), "text/csv": (".csv", "data"),
               "application/vnd.ms-excel": (".csv", "data")}


class FileOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    kind: str
    filename: str
    content_type: str
    size_bytes: int
    caption: str | None
    taken_on: date | None
    created_at: datetime

    @field_serializer("created_at")
    def ser_ts(self, v: datetime) -> str:
        return _utc(v)


@router.post("/{farm_id}/files", response_model=FileOut, status_code=status.HTTP_201_CREATED)
async def upload_file(
    farm: OwnedFarm,
    db: DB,
    file: UploadFile = File(..., description="Photo (JPEG/PNG/WebP), PDF or CSV"),
    caption: Annotated[str | None, Form(max_length=1000)] = None,
    taken_on: Annotated[date | None, Form()] = None,
) -> FarmFile:
    """Upload a crop photo, soil report or other file. Photos are used in AI analyses."""
    limit = get_settings().max_upload_mb * 1024 * 1024
    data = await file.read(limit + 1)
    if len(data) > limit:
        raise HTTPException(413, f"File must be {get_settings().max_upload_mb} MB or smaller")
    if not data:
        raise HTTPException(422, "File is empty")
    ctype = (file.content_type or "").split(";")[0].lower()
    if ctype in IMAGE_TYPES:
        try:
            with Image.open(io.BytesIO(data)) as img:
                img.verify()
        except (UnidentifiedImageError, OSError):
            raise HTTPException(422, "File is not a valid image")
        ext, kind = IMAGE_TYPES[ctype], "photo"
    elif ctype in OTHER_TYPES:
        ext, kind = OTHER_TYPES[ctype]
    else:
        raise HTTPException(415, "Allowed types: JPEG, PNG, WebP, PDF, CSV")

    rel = storage.save(farm.id, data, ext)
    rec = FarmFile(
        farm_id=farm.id, kind=kind, filename=(file.filename or f"upload{ext}")[:255],
        content_type=ctype, size_bytes=len(data), storage_path=rel, caption=caption, taken_on=taken_on,
    )
    db.add(rec)
    db.commit()
    return rec


@router.get("/{farm_id}/files", response_model=list[FileOut])
def list_files(farm: OwnedFarm, db: DB, kind: Literal["photo", "document", "data"] | None = None) -> list[FarmFile]:
    q = select(FarmFile).where(FarmFile.farm_id == farm.id)
    if kind:
        q = q.where(FarmFile.kind == kind)
    return list(db.scalars(q.order_by(FarmFile.created_at.desc())))


def _owned_file(db: DB, file_id: str, farm_id: str) -> FarmFile:
    f = db.get(FarmFile, file_id)
    if f is None or f.farm_id != farm_id:
        raise HTTPException(404, "File not found")
    return f


@router.get("/{farm_id}/files/{file_id}/content")
def download_file(file_id: str, farm: OwnedFarm, db: DB) -> FileResponse:
    f = _owned_file(db, file_id, farm.id)
    return FileResponse(storage.path(f.storage_path), media_type=f.content_type, filename=f.filename)


@router.delete("/{farm_id}/files/{file_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_file(file_id: str, farm: OwnedFarm, db: DB) -> Response:
    f = _owned_file(db, file_id, farm.id)
    storage.delete(f.storage_path)
    db.delete(f)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ---------- Sensor devices ----------


class DeviceIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    device_type: str | None = Field(default=None, max_length=100, description="e.g. soil probe, weather station")


class DeviceOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    name: str
    device_type: str | None
    key_prefix: str
    is_active: bool
    last_seen_at: datetime | None
    created_at: datetime

    @field_serializer("created_at", "last_seen_at")
    def ser_ts(self, v: datetime | None) -> str | None:
        return _utc(v) if v else None


class DeviceCreated(DeviceOut):
    api_key: str = Field(description="Shown only once. The device sends it as the X-Device-Key header.")


@router.post("/{farm_id}/devices", response_model=DeviceCreated, status_code=status.HTTP_201_CREATED)
def register_device(body: DeviceIn, farm: OwnedFarm, db: DB) -> DeviceCreated:
    """Register a sensor for this farm. The response holds its API key, shown only this once."""
    key = "otk_" + secrets.token_urlsafe(32)
    dev = Device(farm_id=farm.id, name=body.name, device_type=body.device_type,
                 key_prefix=key[:12], key_hash=hash_password(key))
    db.add(dev)
    db.commit()
    return DeviceCreated(**DeviceOut.model_validate(dev).model_dump(), api_key=key)


@router.get("/{farm_id}/devices", response_model=list[DeviceOut])
def list_devices(farm: OwnedFarm, db: DB) -> list[Device]:
    return list(db.scalars(select(Device).where(Device.farm_id == farm.id).order_by(Device.created_at)))


@router.delete("/{farm_id}/devices/{device_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_device(device_id: str, farm: OwnedFarm, db: DB) -> Response:
    dev = db.get(Device, device_id)
    if dev is None or dev.farm_id != farm.id:
        raise HTTPException(404, "Device not found")
    db.delete(dev)  # its past readings stay, with device_id cleared
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@ingest_router.post("/readings", response_model=ReadingsCreated, status_code=status.HTTP_201_CREATED)
def ingest_readings(
    body: ReadingsIn,
    db: DB,
    x_device_key: Annotated[str | None, Header(description="The device's API key")] = None,
) -> ReadingsCreated:
    """For sensors: send readings with the device's API key instead of a user token."""
    if not x_device_key or len(x_device_key) < 12:
        raise HTTPException(401, "Missing or invalid X-Device-Key")
    candidates = db.scalars(select(Device).where(Device.key_prefix == x_device_key[:12], Device.is_active)).all()
    dev = next((d for d in candidates if verify_password(x_device_key, d.key_hash)), None)
    if dev is None:
        verify_password(x_device_key, None)  # same timing as a wrong key
        raise HTTPException(401, "Missing or invalid X-Device-Key")
    dev.last_seen_at = datetime.now(timezone.utc)
    return ReadingsCreated(created=_store_readings(db, dev.farm_id, body.readings, "sensor", dev.id))
