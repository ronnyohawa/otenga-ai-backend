"""Farmer outbreak reports: nearby search (privacy-preserving) and optional SMS alerts."""

import logging
import math
from datetime import date, datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Crop, Farm, OutbreakReport, SmsMessage, User
from app.services import disease, sms

log = logging.getLogger("otenga.outbreaks")
PUBLIC_ROUNDING = 0.05  # ~5 km: nearby farmers see roughly where, never the exact farm


def km_between(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def _round(v: float) -> float:
    return round(round(v / PUBLIC_ROUNDING) * PUBLIC_ROUNDING, 2)


def nearby(db: Session, lat: float, lon: float, radius_km: float = 30, days: int = 30,
           exclude_farm_id: str | None = None) -> list[dict]:
    """Recent reports within radius_km, newest first, without identifying the reporter or farm."""
    since = datetime.now(timezone.utc).date() - timedelta(days=days)
    dlat = radius_km / 111.0
    dlon = radius_km / (111.0 * max(math.cos(math.radians(lat)), 0.01))
    rows = db.scalars(select(OutbreakReport).where(
        OutbreakReport.observed_on >= since,
        OutbreakReport.latitude.between(lat - dlat, lat + dlat),
        OutbreakReport.longitude.between(lon - dlon, lon + dlon),
    )).all()
    out = []
    for r in rows:
        if exclude_farm_id and r.farm_id == exclude_farm_id:
            continue
        dist = km_between(lat, lon, r.latitude, r.longitude)
        if dist > radius_km:
            continue
        out.append({
            "id": r.id, "crop": r.crop, "category": r.category, "problem": r.problem, "problem_id": r.problem_id,
            "severity": r.severity, "affected_pct": r.affected_pct, "observed_on": r.observed_on.isoformat(),
            "distance_km": max(1, round(dist)),
            "approx_location": {"latitude": _round(r.latitude), "longitude": _round(r.longitude)},
        })
    out.sort(key=lambda x: (x["observed_on"], -x["distance_km"]), reverse=True)
    return out


def summarize(reports: list[dict]) -> list[dict]:
    """Group nearby reports by problem: count, nearest distance, latest date."""
    groups: dict[str, dict] = {}
    for r in reports:
        key = r["problem_id"] or r["problem"].strip().lower()
        g = groups.setdefault(key, {"problem": r["problem"], "problem_id": r["problem_id"], "crops": set(),
                                    "reports": 0, "nearest_km": r["distance_km"], "latest": r["observed_on"],
                                    "high_severity": 0})
        g["crops"].add(r["crop"])
        g["reports"] += 1
        g["nearest_km"] = min(g["nearest_km"], r["distance_km"])
        g["latest"] = max(g["latest"], r["observed_on"])
        g["high_severity"] += r["severity"] == "high"
    return sorted(({**g, "crops": sorted(g["crops"])} for g in groups.values()),
                  key=lambda g: (-g["reports"], g["nearest_km"]))


async def alert_neighbours(db: Session, report: OutbreakReport, radius_km: float) -> int:
    """SMS farmers within radius who grow an affected crop. At most one alert per farmer per problem per week."""
    key = disease.crop_key(report.crop) or report.crop.strip().lower()
    dlat = radius_km / 111.0
    dlon = radius_km / (111.0 * max(math.cos(math.radians(report.latitude)), 0.01))
    farms = db.scalars(select(Farm).where(
        Farm.latitude.between(report.latitude - dlat, report.latitude + dlat),
        Farm.longitude.between(report.longitude - dlon, report.longitude + dlon),
        Farm.owner_id != report.user_id,
    )).all()
    week_ago = datetime.now(timezone.utc) - timedelta(days=7)
    topic = f"outbreak:{report.problem_id or report.problem.strip().lower()}"[:100]
    sent_to: set[str] = set()
    for farm in farms:
        dist = km_between(report.latitude, report.longitude, farm.latitude, farm.longitude)
        if dist > radius_km or farm.owner_id in sent_to:
            continue
        grows = db.scalars(select(Crop.crop).where(Crop.farm_id == farm.id, Crop.status.in_(["planned", "growing"]))).all()
        if not any((disease.crop_key(c) or c.strip().lower()) == key for c in grows):
            continue
        owner = db.get(User, farm.owner_id)
        if not (owner and owner.phone_number and owner.sms_enabled):
            continue
        recent = db.scalars(select(SmsMessage.id).where(
            SmsMessage.user_id == owner.id, SmsMessage.created_at >= week_ago, SmsMessage.topic == topic)).first()
        if recent:
            continue
        text = sms.to_gsm(
            f"Otenga AI alert: {report.problem} reported on {report.crop} about {max(1, round(dist))} km from "
            f"{farm.name}. Check your {report.crop} this week."
        )
        msg = SmsMessage(user_id=owner.id, farm_id=farm.id, to=owner.phone_number, topic=topic, body=text,
                         segments=sms.segments(text), status="queued")
        db.add(msg)
        db.commit()
        result = await sms.send(owner.phone_number, text)
        msg.status = "sent" if result.ok else "failed"
        msg.provider_status, msg.provider_message_id = result.status, result.message_id
        msg.cost, msg.error = result.cost, result.error
        db.commit()
        sent_to.add(owner.id)
    return len(sent_to)
