"""Collect everything known about a farm into compact facts for the model."""

import asyncio
from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.ai.imagery import FarmImage, photo_for_model, satellite_images
from app.models import Crop, Farm, FarmFile, OutbreakReport, Reading, SoilTest
from app.services import crop_advice, disease, nasa_power, outbreaks, outlook, soil, storage, weather

MAX_PHOTOS = 3


def _round(v: Any, n: int = 1) -> Any:
    return round(v, n) if isinstance(v, (int, float)) else v


def _history_summary(h: dict[str, Any]) -> dict[str, Any]:
    days = h["days"]

    def total(field: str, last: int) -> float | None:
        vals = [d[field] for d in days[-last:] if d[field] is not None]
        return round(sum(vals), 1) if vals else None

    def avg(field: str, last: int) -> float | None:
        vals = [d[field] for d in days[-last:] if d[field] is not None]
        return round(sum(vals) / len(vals), 1) if vals else None

    dry_streak = 0
    for d in reversed(days):
        if d["precipitation_mm"] is None:
            continue
        if d["precipitation_mm"] >= 1:
            break
        dry_streak += 1
    return {
        "period": f"{h['start']} to {h['end']}",
        "rain_mm_last_30_days": total("precipitation_mm", 30),
        "rain_mm_last_90_days": total("precipitation_mm", 90),
        "days_since_rain_over_1mm": dry_streak,
        "avg_max_temp_c_last_30_days": avg("temp_max_c", 30),
        "avg_min_temp_c_last_30_days": avg("temp_min_c", 30),
        "avg_humidity_pct_last_30_days": avg("humidity_pct", 30),
        "avg_solar_kwh_m2_last_30_days": avg("solar_kwh_m2", 30),
        "last_10_days": [
            {"date": d["date"], "rain_mm": d["precipitation_mm"], "tmax_c": d["temp_max_c"], "tmin_c": d["temp_min_c"]}
            for d in days[-10:]
        ],
    }


def next_planting(db: Session, farm_id: str, today) -> "date":
    """Plan the next crop for the month after the current crops' expected harvest (or now if none)."""
    from datetime import date as _date

    harvests = [c.expected_harvest_on for c in db.scalars(select(Crop).where(
        Crop.farm_id == farm_id, Crop.status == "growing")) if c.expected_harvest_on]
    if not harvests or max(harvests) <= today:
        return today
    last = max(harvests)
    return _date(last.year + (last.month // 12), last.month % 12 + 1, 1)


async def gather(db: Session, farm: Farm) -> tuple[dict[str, Any], list[FarmImage], list[str]]:
    """Return (facts, images, data_gaps)."""
    lat, lon = farm.latitude, farm.longitude
    today = datetime.now(timezone.utc).date()
    gaps: list[str] = []

    results = await asyncio.gather(
        weather.current(lat, lon),
        weather.forecast(lat, lon, 7),
        weather.soil_conditions(lat, lon),
        weather.air_quality(lat, lon),
        nasa_power.daily_history(lat, lon, today - timedelta(days=90), today - timedelta(days=1)),
        soil.properties(lat, lon),
        satellite_images(lat, lon, farm.boundary, size_km=12),
        outlook.seasonal(lat, lon),
        outlook.trend(lat, lon),
        outlook.projection(lat, lon),
        crop_advice.for_farm(db, farm, next_planting(db, farm.id, today), limit=8),
        return_exceptions=True,
    )
    names = ["current weather", "weather forecast", "soil moisture", "air quality",
             "climate history", "soil map", "satellite imagery", "seasonal forecast", "climate trend",
             "climate projection", "crop suitability"]
    for name, r in zip(names, results):
        if isinstance(r, Exception):
            gaps.append(f"{name} unavailable ({r})")
    cur, fc, soil_now, aq, hist, soil_map, sat, seas, trend, proj, crop_recs = (
        None if isinstance(r, Exception) else r for r in results)

    facts: dict[str, Any] = {
        "today": today.isoformat(),
        "farm": {
            "name": farm.name, "location": farm.location_name, "latitude": lat, "longitude": lon,
            "area_ha": farm.area_ha, "irrigation": farm.irrigation or "unknown", "notes": farm.notes,
        },
    }

    crops = db.scalars(select(Crop).where(Crop.farm_id == farm.id, Crop.status.in_(["planned", "growing"]))).all()
    facts["crops"] = [
        {"crop": c.crop, "variety": c.variety, "status": c.status, "area_ha": c.area_ha,
         "planted_on": c.planted_on, "days_since_planting": (today - c.planted_on).days if c.planted_on else None,
         "expected_harvest_on": c.expected_harvest_on, "notes": c.notes}
        for c in crops
    ]
    if not crops:
        gaps.append("No crops recorded for this farm")

    if cur:
        facts["weather_now"] = {**cur["conditions"], "local_time": cur["time"]}
    if fc:
        facts["forecast_7_days"] = [
            {k: d[k] for k in ("date", "description", "temp_max_c", "temp_min_c", "precipitation_mm",
                               "precipitation_probability_pct", "wind_speed_max_kmh", "uv_index_max")}
            for d in fc["days"]
        ]
    if hist:
        facts["recent_climate"] = _history_summary(hist)
    if soil_now:
        facts["soil_conditions_now_modelled"] = {
            "soil_moisture_m3_m3": soil_now["soil_moisture_m3_m3"],
            "soil_temperature_c": soil_now["soil_temperature_c"],
            "next_7_days_water_balance": soil_now["next_7_days"],
        }
    if soil_map and soil_map["available"]:
        facts["soil_map_0_30cm"] = soil_map["topsoil_0_30cm"]
    elif soil_map:
        gaps.append("No soil map data at this location")
    if aq:
        facts["air_quality"] = {"us_aqi": aq["us_aqi"], "category": aq["us_aqi_category"],
                                "pm2_5": aq["pollutants_ugm3"]["pm2_5"]}

    predictions: dict[str, Any] = {}
    if seas:
        predictions["seasonal_forecast_next_months"] = [
            {k: m[k] for k in ("month", "rain_mm", "rain_normal_mm", "rain_outlook", "temp_anomaly_c", "temp_outlook")}
            for m in seas["months"]]
    if trend:
        predictions["climate_trend_since_1981"] = {k: trend[k] for k in (
            "period", "temp_trend_c_per_decade", "rain_trend_mm_per_decade", "temp_c", "annual_rain_mm")}
    if proj:
        predictions["climate_projection_2040s"] = {k: proj[k] for k in (
            "baseline", "future", "scenario", "temp_change_c", "rain_change_pct")}
    if crop_recs:
        predictions["crop_suitability_next_season"] = {
            "planting_month": crop_recs["planting_month"],
            "soil_ph_used": crop_recs["inputs"]["soil_ph"], "soil_ph_source": crop_recs["inputs"]["soil_ph_source"],
            "top_crops": [{k: c[k] for k in ("crop", "score", "rating", "type", "best_planting_month",
                                             "score_if_limed", "notes")} for c in crop_recs["recommendations"]],
            "soil_advice": crop_recs["soil_advice"],
        }
    own = db.scalars(select(OutbreakReport).where(
        OutbreakReport.farm_id == farm.id, OutbreakReport.observed_on >= today - timedelta(days=60))
        .order_by(OutbreakReport.observed_on.desc())).all()
    if own:
        predictions["problems_reported_on_this_farm_last_60_days"] = [
            {"crop": o.crop, "problem": o.problem, "severity": o.severity, "affected_pct": o.affected_pct,
             "observed_on": o.observed_on, "notes": o.notes} for o in own]
    crop_names = [c.crop for c in crops]
    if crop_names:
        near = outbreaks.nearby(db, lat, lon, radius_km=30, days=30, exclude_farm_id=farm.id)
        try:
            risk = await disease.risks(lat, lon, crop_names, near)
            predictions["disease_pest_risk_next_7_days"] = [
                {k: r[k] for k in ("name", "type", "crops", "risk", "favourable_days", "nearby_reports", "advice")}
                for r in risk["risks"] if r["risk"] != "low"]
            predictions["low_risk_checked"] = [r["name"] for r in risk["risks"] if r["risk"] == "low"]
        except Exception as err:
            gaps.append(f"disease risk unavailable ({err})")
        if near:
            predictions["farmer_outbreak_reports_within_30km"] = outbreaks.summarize(near)
    facts["predictions"] = predictions

    tests = db.scalars(select(SoilTest).where(SoilTest.farm_id == farm.id)
                       .order_by(SoilTest.sampled_on.desc()).limit(3)).all()
    facts["soil_tests"] = [
        {k: getattr(t, k) for k in ("sampled_on", "depth_cm", "ph", "organic_carbon_pct", "nitrogen_pct",
                                    "phosphorus_ppm", "potassium_ppm", "cec_cmol_kg", "ec_ds_m", "texture", "notes")
         if getattr(t, k) is not None}
        for t in tests
    ]
    if not tests:
        gaps.append("No soil test from the farm (estimates come from regional soil maps)")

    since = datetime.now(timezone.utc) - timedelta(days=30)
    rows = db.execute(
        select(Reading.metric, Reading.unit, func.count(), func.min(Reading.value), func.max(Reading.value),
               func.avg(Reading.value), func.max(Reading.recorded_at))
        .where(Reading.farm_id == farm.id, Reading.recorded_at >= since)
        .group_by(Reading.metric, Reading.unit)
    ).all()
    facts["farm_measurements_last_30_days"] = []
    for metric, unit, n, vmin, vmax, vavg, last_at in rows:
        latest = db.scalars(select(Reading.value).where(
            Reading.farm_id == farm.id, Reading.metric == metric, Reading.recorded_at == last_at)).first()
        facts["farm_measurements_last_30_days"].append({
            "metric": metric, "unit": unit, "readings": n, "latest": _round(latest, 2),
            "latest_at": last_at.isoformat() if last_at else None,
            "min": _round(vmin, 2), "max": _round(vmax, 2), "avg": _round(vavg, 2),
        })

    images: list[FarmImage] = []
    if sat:
        images, sat_errors = sat
        gaps.extend(f"satellite layer unavailable: {e}" for e in sat_errors)

    photos = db.scalars(select(FarmFile).where(FarmFile.farm_id == farm.id, FarmFile.kind == "photo")
                        .order_by(FarmFile.created_at.desc()).limit(MAX_PHOTOS)).all()
    for p in photos:
        try:
            images.append(FarmImage(
                f"Farmer photo: {p.filename}",
                (p.caption or "Photo uploaded by the farmer") + (f" (taken {p.taken_on})" if p.taken_on else ""),
                None, p.taken_on, photo_for_model(storage.read(p.storage_path)), kind="photo",
            ))
        except Exception as err:
            gaps.append(f"Could not read photo {p.filename}: {err}")
    if not photos:
        gaps.append("No crop photos uploaded (close-up photos help spot pests and diseases)")

    return facts, images, gaps
