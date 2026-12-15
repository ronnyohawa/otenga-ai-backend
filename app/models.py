import uuid
from datetime import date, datetime, timezone
from typing import Any

from sqlalchemy import JSON, Boolean, Date, DateTime, Float, ForeignKey, Index, Integer, String, Text
from sqlalchemy import true
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _uuid() -> str:
    return str(uuid.uuid4())


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    email: Mapped[str] = mapped_column(String(320), unique=True, index=True)
    full_name: Mapped[str] = mapped_column(String(200))
    password_hash: Mapped[str] = mapped_column(String(255))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    # SMS: E.164 number like +254712345678; analyses are texted here when sms_enabled
    phone_number: Mapped[str | None] = mapped_column(String(20))
    sms_enabled: Mapped[bool] = mapped_column(Boolean, default=True, server_default=true())
    # Daily weather/disease alerts by SMS (alerts always appear in the app)
    sms_alerts_enabled: Mapped[bool] = mapped_column(Boolean, default=True, server_default=true())


class Farm(Base):
    __tablename__ = "farms"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    owner_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(200))
    latitude: Mapped[float] = mapped_column(Float)
    longitude: Mapped[float] = mapped_column(Float)
    area_ha: Mapped[float | None] = mapped_column(Float)
    location_name: Mapped[str | None] = mapped_column(String(200))
    # Optional field outline as a GeoJSON Polygon
    boundary: Mapped[dict[str, Any] | None] = mapped_column(JSON)
    irrigation: Mapped[str | None] = mapped_column(String(50))  # none | drip | sprinkler | furrow | other
    notes: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, onupdate=_now)

    crops: Mapped[list["Crop"]] = relationship(back_populates="farm", cascade="all, delete-orphan")
    soil_tests: Mapped[list["SoilTest"]] = relationship(back_populates="farm", cascade="all, delete-orphan")
    readings: Mapped[list["Reading"]] = relationship(back_populates="farm", cascade="all, delete-orphan")
    files: Mapped[list["FarmFile"]] = relationship(back_populates="farm", cascade="all, delete-orphan")
    devices: Mapped[list["Device"]] = relationship(back_populates="farm", cascade="all, delete-orphan")
    analyses: Mapped[list["Analysis"]] = relationship(back_populates="farm", cascade="all, delete-orphan")
    outbreak_reports: Mapped[list["OutbreakReport"]] = relationship(cascade="all, delete-orphan")
    alerts: Mapped[list["FarmAlert"]] = relationship(cascade="all, delete-orphan")


class Crop(Base):
    """A crop planted (or planned) on a farm."""

    __tablename__ = "crops"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    farm_id: Mapped[str] = mapped_column(ForeignKey("farms.id", ondelete="CASCADE"), index=True)
    crop: Mapped[str] = mapped_column(String(100))
    variety: Mapped[str | None] = mapped_column(String(100))
    area_ha: Mapped[float | None] = mapped_column(Float)
    planted_on: Mapped[date | None] = mapped_column(Date)
    expected_harvest_on: Mapped[date | None] = mapped_column(Date)
    status: Mapped[str] = mapped_column(String(20), default="growing")  # planned|growing|harvested|failed
    yield_kg: Mapped[float | None] = mapped_column(Float)
    notes: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)

    farm: Mapped[Farm] = relationship(back_populates="crops")


class SoilTest(Base):
    """Results of a soil sample, e.g. from a lab or a test kit."""

    __tablename__ = "soil_tests"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    farm_id: Mapped[str] = mapped_column(ForeignKey("farms.id", ondelete="CASCADE"), index=True)
    sampled_on: Mapped[date] = mapped_column(Date)
    depth_cm: Mapped[int | None] = mapped_column(Integer)
    ph: Mapped[float | None] = mapped_column(Float)
    organic_carbon_pct: Mapped[float | None] = mapped_column(Float)
    nitrogen_pct: Mapped[float | None] = mapped_column(Float)
    phosphorus_ppm: Mapped[float | None] = mapped_column(Float)
    potassium_ppm: Mapped[float | None] = mapped_column(Float)
    cec_cmol_kg: Mapped[float | None] = mapped_column(Float)
    ec_ds_m: Mapped[float | None] = mapped_column(Float)
    texture: Mapped[str | None] = mapped_column(String(50))
    lab: Mapped[str | None] = mapped_column(String(200))
    notes: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)

    farm: Mapped[Farm] = relationship(back_populates="soil_tests")


class Reading(Base):
    """One measurement at a point in time: entered by hand, imported from CSV, or sent by a sensor."""

    __tablename__ = "readings"
    __table_args__ = (Index("ix_readings_farm_metric_time", "farm_id", "metric", "recorded_at"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    farm_id: Mapped[str] = mapped_column(ForeignKey("farms.id", ondelete="CASCADE"))
    metric: Mapped[str] = mapped_column(String(50))
    value: Mapped[float] = mapped_column(Float)
    unit: Mapped[str | None] = mapped_column(String(20))
    recorded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    source: Mapped[str] = mapped_column(String(20), default="manual")  # manual | csv | sensor
    device_id: Mapped[str | None] = mapped_column(ForeignKey("devices.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)

    farm: Mapped[Farm] = relationship(back_populates="readings")


class FarmFile(Base):
    """A file the farmer uploaded: crop photos, documents, CSV exports."""

    __tablename__ = "farm_files"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    farm_id: Mapped[str] = mapped_column(ForeignKey("farms.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(20))  # photo | document | data
    filename: Mapped[str] = mapped_column(String(255))
    content_type: Mapped[str] = mapped_column(String(100))
    size_bytes: Mapped[int] = mapped_column(Integer)
    storage_path: Mapped[str] = mapped_column(String(500))
    caption: Mapped[str | None] = mapped_column(Text)
    taken_on: Mapped[date | None] = mapped_column(Date)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)

    farm: Mapped[Farm] = relationship(back_populates="files")


class Device(Base):
    """A sensor or gateway allowed to send readings for one farm."""

    __tablename__ = "devices"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    farm_id: Mapped[str] = mapped_column(ForeignKey("farms.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(200))
    device_type: Mapped[str | None] = mapped_column(String(100))
    key_prefix: Mapped[str] = mapped_column(String(16), index=True)
    key_hash: Mapped[str] = mapped_column(String(255))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    last_seen_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)

    farm: Mapped[Farm] = relationship(back_populates="devices")


class Analysis(Base):
    """An AI-generated farm report."""

    __tablename__ = "analyses"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    farm_id: Mapped[str] = mapped_column(ForeignKey("farms.id", ondelete="CASCADE"), index=True)
    status: Mapped[str] = mapped_column(String(20), default="pending")  # pending|running|completed|failed
    question: Mapped[str | None] = mapped_column(Text)
    provider: Mapped[str | None] = mapped_column(String(50))
    model: Mapped[str | None] = mapped_column(String(100))
    report: Mapped[dict[str, Any] | None] = mapped_column(JSON)
    images: Mapped[list[dict[str, Any]] | None] = mapped_column(JSON)
    inputs: Mapped[dict[str, Any] | None] = mapped_column(JSON)
    error: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    farm: Mapped[Farm] = relationship(back_populates="analyses")


class SmsMessage(Base):
    """An SMS sent (or attempted) through Africa's Talking."""

    __tablename__ = "sms_messages"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    farm_id: Mapped[str | None] = mapped_column(ForeignKey("farms.id", ondelete="SET NULL"))
    analysis_id: Mapped[str | None] = mapped_column(ForeignKey("analyses.id", ondelete="SET NULL"), index=True)
    to: Mapped[str] = mapped_column(String(20))
    topic: Mapped[str | None] = mapped_column(String(100), index=True)  # e.g. "analysis", "outbreak:fall_armyworm"
    body: Mapped[str] = mapped_column(Text)
    segments: Mapped[int] = mapped_column(Integer)
    # queued -> sent -> delivered, or failed at any point
    status: Mapped[str] = mapped_column(String(20), default="queued")
    provider_status: Mapped[str | None] = mapped_column(String(50))
    provider_message_id: Mapped[str | None] = mapped_column(String(100), index=True)
    cost: Mapped[str | None] = mapped_column(String(30))
    error: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, onupdate=_now)


class OutbreakReport(Base):
    """A pest or disease a farmer has seen on their farm, shared (approximately located) with neighbours."""

    __tablename__ = "outbreak_reports"
    __table_args__ = (Index("ix_outbreaks_location_time", "latitude", "longitude", "observed_on"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    farm_id: Mapped[str] = mapped_column(ForeignKey("farms.id", ondelete="CASCADE"), index=True)
    crop: Mapped[str] = mapped_column(String(100))
    category: Mapped[str] = mapped_column(String(20))  # pest | disease | other
    problem: Mapped[str] = mapped_column(String(200))  # e.g. "Fall armyworm" or a known id like fall_armyworm
    problem_id: Mapped[str | None] = mapped_column(String(50))  # matches a disease-risk rule id when known
    severity: Mapped[str] = mapped_column(String(10))  # low | medium | high
    affected_pct: Mapped[float | None] = mapped_column(Float)
    notes: Mapped[str | None] = mapped_column(Text)
    photo_file_id: Mapped[str | None] = mapped_column(ForeignKey("farm_files.id", ondelete="SET NULL"))
    latitude: Mapped[float] = mapped_column(Float)
    longitude: Mapped[float] = mapped_column(Float)
    observed_on: Mapped[date] = mapped_column(Date)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


class FarmAlert(Base):
    """A warning raised by the daily check (high disease risk, heavy rain, heat...), shown in the app and texted."""

    __tablename__ = "farm_alerts"
    __table_args__ = (Index("ix_farm_alerts_farm_key", "farm_id", "key", "created_at"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    farm_id: Mapped[str] = mapped_column(ForeignKey("farms.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(30))  # disease | pest | heavy_rain | heat | frost | dry_spell
    key: Mapped[str] = mapped_column(String(120))  # identifies the event, so it is only alerted once
    severity: Mapped[str] = mapped_column(String(10))  # medium | high
    title: Mapped[str] = mapped_column(String(200))
    message: Mapped[str] = mapped_column(Text)
    starts_on: Mapped[date | None] = mapped_column(Date)
    ends_on: Mapped[date | None] = mapped_column(Date)
    sms_message_id: Mapped[str | None] = mapped_column(ForeignKey("sms_messages.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


class AlertRun(Base):
    """One daily alert check. run_date is unique so two server processes can't both run the same day."""

    __tablename__ = "alert_runs"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    run_date: Mapped[str] = mapped_column(String(40), unique=True)  # YYYY-MM-DD, or YYYY-MM-DD/forced-<id>
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    farms_checked: Mapped[int] = mapped_column(Integer, default=0)
    alerts_created: Mapped[int] = mapped_column(Integer, default=0)
    sms_sent: Mapped[int] = mapped_column(Integer, default=0)
    sms_failed: Mapped[int] = mapped_column(Integer, default=0)
    error: Mapped[str | None] = mapped_column(Text)
