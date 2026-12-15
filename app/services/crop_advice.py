"""Gather a farm's soil and climate and run the crop suitability model."""

import asyncio
from datetime import date, datetime, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Farm, SoilTest
from app.services import crops, outlook, soil


async def site_climate(lat: float, lon: float) -> tuple[crops.SiteClimate, float | None, list[str]]:
    """Long-term monthly averages, adjusted by the seasonal forecast where available."""
    clim, seas = await asyncio.gather(outlook.climatology(lat, lon), outlook.seasonal(lat, lon, 6),
                                      return_exceptions=True)
    if isinstance(clim, Exception):
        raise clim
    temp, rain, adjusted, gaps = dict(clim["temp_c"]), dict(clim["rain_mm"]), set(), []
    elevation = None
    if isinstance(seas, Exception):
        gaps.append(f"Seasonal forecast unavailable ({seas}); using long-term averages only")
    else:
        elevation = seas.get("elevation_m")
        for m in seas["months"]:
            month = int(m["month"][5:7])
            if m["rain_anomaly_pct"] is not None:
                rain[month] = round(rain[month] * max(0.0, 1 + m["rain_anomaly_pct"] / 100), 1)
            if m["temp_anomaly_c"] is not None:
                temp[month] = round(temp[month] + m["temp_anomaly_c"], 1)
            adjusted.add(month)
    return crops.SiteClimate(temp, rain, adjusted), elevation, gaps


async def for_farm(db: Session, farm: Farm, planting: date | None = None, limit: int = 10) -> dict[str, Any]:
    planting = planting or datetime.now(timezone.utc).date()
    test = db.scalars(select(SoilTest).where(SoilTest.farm_id == farm.id, SoilTest.ph.is_not(None))
                      .order_by(SoilTest.sampled_on.desc()).limit(1)).first()
    climate_res, soil_map = await asyncio.gather(
        site_climate(farm.latitude, farm.longitude), soil.properties(farm.latitude, farm.longitude),
        return_exceptions=True)
    if isinstance(climate_res, Exception):
        raise climate_res
    climate, elevation, gaps = climate_res
    if isinstance(soil_map, Exception):
        gaps.append(f"Soil map unavailable ({soil_map})")
        soil_map = None

    top = (soil_map or {}).get("topsoil_0_30cm", {}) if soil_map and soil_map.get("available") else {}
    if test:
        ph, ph_source = test.ph, f"your soil test of {test.sampled_on.isoformat()}"
    elif top.get("ph") is not None:
        ph, ph_source = top["ph"], "regional soil map (no soil test yet)"
        gaps.append("No soil test with pH: add one for more reliable recommendations")
    else:
        ph, ph_source = None, None
        gaps.append("Soil pH unknown: pH was not scored")
    texture = (test.texture if test and test.texture else None) or top.get("texture")
    test_dict = None if not test else {k: getattr(test, k) for k in
                                        ("phosphorus_ppm", "potassium_ppm", "organic_carbon_pct", "nitrogen_pct")}
    irrigated = (farm.irrigation or "none") in crops.IRRIGATED

    ranked = crops.recommend(climate, planting.month, ph, texture, elevation, irrigated, limit)
    return {
        "farm_id": farm.id,
        "planting_month": planting.strftime("%B %Y"),
        "inputs": {
            "soil_ph": ph, "soil_ph_source": ph_source, "soil_texture": texture,
            "elevation_m": elevation, "irrigated": irrigated,
            "expected_rain_mm_by_month": {date(2001, m, 1).strftime("%b"): climate.rain_mm[m] for m in range(1, 13)},
            "expected_temp_c_by_month": {date(2001, m, 1).strftime("%b"): climate.temp_c[m] for m in range(1, 13)},
            "forecast_adjusted_months": [date(2001, m, 1).strftime("%b") for m in sorted(climate.forecast_months)],
        },
        "recommendations": ranked,
        "soil_advice": crops.soil_notes(test_dict, ph),
        "data_gaps": gaps,
        "method": "Each crop is scored 0-100 on temperature and rainfall over its growing season and on soil pH, "
                  "using FAO EcoCrop requirements; the lowest score counts. Rainfall and temperature are long-term "
                  "averages adjusted by the 6-month seasonal forecast.",
        "sources": [crops.SOURCE, outlook.TREND_SOURCE, outlook.SEASONAL_SOURCE],
    }
