from datetime import date, datetime, timezone
from typing import Any, Literal

from fastapi import APIRouter, HTTPException, Response, status
from pydantic import BaseModel, ConfigDict, Field, field_serializer, field_validator, model_validator
from sqlalchemy import select

from app.models import Crop, Farm, SoilTest
from app.routes.deps import DB, OwnedFarm
from app.security import CurrentUser

router = APIRouter(prefix="/api/farms", tags=["farms"])


def _utc(v: datetime) -> str:
    if v.tzinfo is None:
        v = v.replace(tzinfo=timezone.utc)
    return v.isoformat().replace("+00:00", "Z")


# ---------- Farms ----------

Irrigation = Literal["none", "drip", "sprinkler", "furrow", "flood", "other"]


def _check_polygon(v: dict[str, Any] | None) -> dict[str, Any] | None:
    if v is None:
        return v
    coords = v.get("coordinates")
    if v.get("type") != "Polygon" or not isinstance(coords, list) or not coords:
        raise ValueError('boundary must be a GeoJSON Polygon: {"type": "Polygon", "coordinates": [[[lon, lat], ...]]}')
    ring = coords[0]
    if not isinstance(ring, list) or len(ring) < 4 or ring[0] != ring[-1]:
        raise ValueError("boundary ring needs at least 4 [lon, lat] points and must end where it starts")
    for pt in ring:
        if not (isinstance(pt, list) and len(pt) >= 2 and -180 <= pt[0] <= 180 and -90 <= pt[1] <= 90):
            raise ValueError("boundary points must be [longitude, latitude]")
    return v


class FarmIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    area_ha: float | None = Field(default=None, gt=0, le=1_000_000)
    location_name: str | None = Field(default=None, max_length=200)
    boundary: dict[str, Any] | None = None
    irrigation: Irrigation | None = None
    notes: str | None = Field(default=None, max_length=5000)

    @field_validator("boundary")
    @classmethod
    def check_boundary(cls, v: dict[str, Any] | None) -> dict[str, Any] | None:
        return _check_polygon(v)


class FarmUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    area_ha: float | None = Field(default=None, gt=0, le=1_000_000)
    location_name: str | None = Field(default=None, max_length=200)
    boundary: dict[str, Any] | None = None
    irrigation: Irrigation | None = None
    notes: str | None = Field(default=None, max_length=5000)

    @field_validator("boundary")
    @classmethod
    def check_boundary(cls, v: dict[str, Any] | None) -> dict[str, Any] | None:
        return _check_polygon(v)


class FarmOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    name: str
    latitude: float
    longitude: float
    area_ha: float | None
    location_name: str | None
    boundary: dict[str, Any] | None
    irrigation: str | None
    notes: str | None
    created_at: datetime
    updated_at: datetime

    @field_serializer("created_at", "updated_at")
    def ser_ts(self, v: datetime) -> str:
        return _utc(v)


@router.post("", response_model=FarmOut, status_code=status.HTTP_201_CREATED)
def create_farm(body: FarmIn, user: CurrentUser, db: DB) -> Farm:
    farm = Farm(owner_id=user.id, **body.model_dump())
    db.add(farm)
    db.commit()
    return farm


@router.get("", response_model=list[FarmOut])
def list_farms(user: CurrentUser, db: DB) -> list[Farm]:
    return list(db.scalars(select(Farm).where(Farm.owner_id == user.id).order_by(Farm.created_at)))


@router.get("/{farm_id}", response_model=FarmOut)
def get_farm(farm: OwnedFarm) -> Farm:
    return farm


@router.patch("/{farm_id}", response_model=FarmOut)
def update_farm(body: FarmUpdate, farm: OwnedFarm, db: DB) -> Farm:
    for key, value in body.model_dump(exclude_unset=True).items():
        if value is None and key in ("name", "latitude", "longitude"):
            raise HTTPException(422, f"{key} cannot be null")
        setattr(farm, key, value)
    db.commit()
    return farm


@router.delete("/{farm_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_farm(farm: OwnedFarm, db: DB) -> Response:
    from app.services import storage

    storage.delete_farm_files(farm.id)
    db.delete(farm)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ---------- Crops ----------

CropStatus = Literal["planned", "growing", "harvested", "failed"]


class CropIn(BaseModel):
    crop: str = Field(min_length=1, max_length=100, description="e.g. maize, beans, tomatoes")
    variety: str | None = Field(default=None, max_length=100)
    area_ha: float | None = Field(default=None, gt=0)
    planted_on: date | None = None
    expected_harvest_on: date | None = None
    status: CropStatus = "growing"
    yield_kg: float | None = Field(default=None, ge=0)
    notes: str | None = Field(default=None, max_length=5000)

    @model_validator(mode="after")
    def _dates(self) -> "CropIn":
        if self.planted_on and self.expected_harvest_on and self.expected_harvest_on < self.planted_on:
            raise ValueError("expected_harvest_on must be after planted_on")
        return self


class CropUpdate(BaseModel):
    crop: str | None = Field(default=None, min_length=1, max_length=100)
    variety: str | None = Field(default=None, max_length=100)
    area_ha: float | None = Field(default=None, gt=0)
    planted_on: date | None = None
    expected_harvest_on: date | None = None
    status: CropStatus | None = None
    yield_kg: float | None = Field(default=None, ge=0)
    notes: str | None = Field(default=None, max_length=5000)


class CropOut(CropIn):
    model_config = ConfigDict(from_attributes=True)

    id: str
    farm_id: str
    created_at: datetime

    @field_serializer("created_at")
    def ser_ts(self, v: datetime) -> str:
        return _utc(v)


def _owned_child(db: DB, model: type, child_id: str, farm: Farm, label: str):
    obj = db.get(model, child_id)
    if obj is None or obj.farm_id != farm.id:
        raise HTTPException(404, f"{label} not found")
    return obj


@router.post("/{farm_id}/crops", response_model=CropOut, status_code=status.HTTP_201_CREATED)
def add_crop(body: CropIn, farm: OwnedFarm, db: DB) -> Crop:
    crop = Crop(farm_id=farm.id, **body.model_dump())
    db.add(crop)
    db.commit()
    return crop


@router.get("/{farm_id}/crops", response_model=list[CropOut])
def list_crops(farm: OwnedFarm, db: DB) -> list[Crop]:
    return list(db.scalars(select(Crop).where(Crop.farm_id == farm.id).order_by(Crop.created_at.desc())))


@router.patch("/{farm_id}/crops/{crop_id}", response_model=CropOut)
def update_crop(crop_id: str, body: CropUpdate, farm: OwnedFarm, db: DB) -> Crop:
    crop = _owned_child(db, Crop, crop_id, farm, "Crop")
    for key, value in body.model_dump(exclude_unset=True).items():
        if value is None and key in ("crop", "status"):
            raise HTTPException(422, f"{key} cannot be null")
        setattr(crop, key, value)
    db.commit()
    return crop


@router.delete("/{farm_id}/crops/{crop_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_crop(crop_id: str, farm: OwnedFarm, db: DB) -> Response:
    db.delete(_owned_child(db, Crop, crop_id, farm, "Crop"))
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ---------- Soil tests ----------


class SoilTestIn(BaseModel):
    sampled_on: date
    depth_cm: int | None = Field(default=None, gt=0, le=300)
    ph: float | None = Field(default=None, ge=0, le=14)
    organic_carbon_pct: float | None = Field(default=None, ge=0, le=100)
    nitrogen_pct: float | None = Field(default=None, ge=0, le=100)
    phosphorus_ppm: float | None = Field(default=None, ge=0)
    potassium_ppm: float | None = Field(default=None, ge=0)
    cec_cmol_kg: float | None = Field(default=None, ge=0)
    ec_ds_m: float | None = Field(default=None, ge=0)
    texture: str | None = Field(default=None, max_length=50, description="e.g. clay loam, sandy")
    lab: str | None = Field(default=None, max_length=200)
    notes: str | None = Field(default=None, max_length=5000)


class SoilTestOut(SoilTestIn):
    model_config = ConfigDict(from_attributes=True)

    id: str
    farm_id: str
    created_at: datetime

    @field_serializer("created_at")
    def ser_ts(self, v: datetime) -> str:
        return _utc(v)


@router.post("/{farm_id}/soil-tests", response_model=SoilTestOut, status_code=status.HTTP_201_CREATED)
def add_soil_test(body: SoilTestIn, farm: OwnedFarm, db: DB) -> SoilTest:
    test = SoilTest(farm_id=farm.id, **body.model_dump())
    db.add(test)
    db.commit()
    return test


@router.get("/{farm_id}/soil-tests", response_model=list[SoilTestOut])
def list_soil_tests(farm: OwnedFarm, db: DB) -> list[SoilTest]:
    return list(db.scalars(select(SoilTest).where(SoilTest.farm_id == farm.id).order_by(SoilTest.sampled_on.desc())))


@router.delete("/{farm_id}/soil-tests/{test_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_soil_test(test_id: str, farm: OwnedFarm, db: DB) -> Response:
    db.delete(_owned_child(db, SoilTest, test_id, farm, "Soil test"))
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
