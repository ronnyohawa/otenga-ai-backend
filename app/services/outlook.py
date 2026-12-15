"""Climate outlook: seasonal forecast, local climate trend and climate change projections."""

import asyncio
import calendar
from datetime import date, datetime, timezone
from statistics import mean
from typing import Any

from app.http import TTLCache, UpstreamError, fetch

SEASONAL_SOURCE = {
    "name": "ECMWF SEAS5 seasonal forecast via Open-Meteo",
    "url": "https://open-meteo.com/en/docs/seasonal-forecast-api",
    "license": "CC BY 4.0",
    "attribution": "Seasonal forecast: ECMWF SEAS5 via Open-Meteo.com",
}
TREND_SOURCE = {
    "name": "NASA POWER", "url": "https://power.larc.nasa.gov", "license": "Open data (NASA)",
    "attribution": "Data from the NASA Langley Research Center (LaRC) POWER Project",
}
PROJECTION_SOURCE = {
    "name": "CMIP6 HighResMIP climate models via Open-Meteo",
    "url": "https://open-meteo.com/en/docs/climate-api",
    "license": "CC BY 4.0",
    "attribution": "Climate projections: CMIP6 (HighResMIP) via Open-Meteo.com",
}

PROJECTION_MODELS = ["EC_Earth3P_HR", "MRI_AGCM3_2_S", "MPI_ESM1_2_XR"]
BASELINE = (1995, 2014)
FUTURE = (2040, 2049)

_seasonal_cache = TTLCache(ttl=12 * 3600, max_items=300)
_clim_cache = TTLCache(ttl=30 * 24 * 3600, max_items=300)
_trend_cache = TTLCache(ttl=30 * 24 * 3600, max_items=300)
_projection_cache = TTLCache(ttl=30 * 24 * 3600, max_items=200)


def _key(lat: float, lon: float) -> tuple:
    return (round(lat, 2), round(lon, 2))


def _rain_label(pct: float | None) -> str | None:
    if pct is None:
        return None
    return "wetter than normal" if pct >= 20 else "drier than normal" if pct <= -20 else "near normal"


def _temp_label(anom: float | None) -> str | None:
    if anom is None:
        return None
    return "warmer than normal" if anom >= 0.5 else "cooler than normal" if anom <= -0.5 else "near normal"


async def climatology(lat: float, lon: float) -> dict[str, Any]:
    """Long-term monthly averages (NASA POWER): {'temp_c': {1..12}, 'rain_mm': {1..12}}."""
    key = _key(lat, lon)
    if (hit := _clim_cache.get(key)) is not None:
        return hit
    res = await fetch("NASA POWER", "https://power.larc.nasa.gov/api/temporal/climatology/point",
                      {"parameters": "T2M,PRECTOTCORR", "community": "AG", "latitude": lat, "longitude": lon,
                       "format": "JSON"}, timeout=60)
    p = res.json()["properties"]["parameter"]
    months = [m.upper() for m in calendar.month_abbr[1:]]
    result = {
        "temp_c": {i: p["T2M"][m] for i, m in enumerate(months, start=1)},
        # mm/day -> mm/month
        "rain_mm": {i: round(p["PRECTOTCORR"][m] * calendar.monthrange(2001, i)[1], 1) for i, m in enumerate(months, start=1)},
        "annual_temp_c": p["T2M"]["ANN"],
        "annual_rain_mm": round(p["PRECTOTCORR"]["ANN"] * 365, 0),
    }
    _clim_cache.set(key, result)
    return result


async def seasonal(lat: float, lon: float, months: int = 6) -> dict[str, Any]:
    """Monthly forecast for the coming months, relative to normal (ECMWF SEAS5)."""
    key = (*_key(lat, lon), months)
    if (hit := _seasonal_cache.get(key)) is not None:
        return hit
    res = await fetch("Open-Meteo", "https://seasonal-api.open-meteo.com/v1/seasonal", {
        "latitude": lat, "longitude": lon, "forecast_months": months, "timezone": "auto",
        "monthly": "precipitation_mean,precipitation_anomaly,temperature_2m_mean,temperature_2m_anomaly",
    }, timeout=30)
    data = res.json()
    m = data["monthly"]
    out = []
    for i, start in enumerate(m["time"]):
        rain, anom = m["precipitation_mean"][i], m["precipitation_anomaly"][i]
        normal = rain - anom if rain is not None and anom is not None else None
        pct = round(anom / normal * 100) if normal and normal > 0 else None
        tanom = m["temperature_2m_anomaly"][i]
        out.append({
            "month": start[:7],
            "rain_mm": rain,
            "rain_normal_mm": round(normal, 1) if normal is not None else None,
            "rain_anomaly_pct": pct,
            "rain_outlook": _rain_label(pct),
            "temp_anomaly_c": tanom,
            "temp_outlook": _temp_label(tanom),
        })
    result = {"elevation_m": data.get("elevation"), "months": out,
              "note": "Area forecast from a global model; shows whether months are likely wetter/drier or "
                      "warmer/cooler than normal, not exact amounts. Updated monthly.",
              "source": SEASONAL_SOURCE}
    _seasonal_cache.set(key, result)
    return result


def _slope_per_decade(xs: list[int], ys: list[float]) -> float:
    mx, my = mean(xs), mean(ys)
    den = sum((x - mx) ** 2 for x in xs)
    return 10 * sum((x - mx) * (y - my) for x, y in zip(xs, ys)) / den if den else 0.0


async def trend(lat: float, lon: float) -> dict[str, Any]:
    """How the local climate has changed since 1981 (NASA POWER monthly data)."""
    key = _key(lat, lon)
    if (hit := _trend_cache.get(key)) is not None:
        return hit
    last_year = datetime.now(timezone.utc).year - 1
    res = await fetch("NASA POWER", "https://power.larc.nasa.gov/api/temporal/monthly/point", {
        "parameters": "T2M,PRECTOTCORR", "community": "AG", "latitude": lat, "longitude": lon,
        "start": 1981, "end": last_year, "format": "JSON"}, timeout=60)
    p = res.json()["properties"]["parameter"]
    years, temps, rains = [], [], []
    for y in range(1981, last_year + 1):
        t, r = p["T2M"].get(f"{y}13"), p["PRECTOTCORR"].get(f"{y}13")
        if t is None or r is None or t == -999 or r == -999:
            continue
        years.append(y)
        temps.append(t)
        rains.append(r * 365)
    if len(years) < 10:
        raise UpstreamError("NASA POWER", "not enough years of data for a trend")
    first, last = slice(0, 10), slice(-10, None)
    result = {
        "period": f"{years[0]}-{years[-1]}",
        "temp_trend_c_per_decade": round(_slope_per_decade(years, temps), 2),
        "rain_trend_mm_per_decade": round(_slope_per_decade(years, rains)),
        "temp_c": {"first_10_years": round(mean(temps[first]), 2), "last_10_years": round(mean(temps[last]), 2)},
        "annual_rain_mm": {"first_10_years": round(mean(rains[first])), "last_10_years": round(mean(rains[last]))},
        "years": [{"year": y, "temp_c": round(t, 2), "rain_mm": round(r)} for y, t, r in zip(years, temps, rains)],
        "source": TREND_SOURCE,
    }
    _trend_cache.set(key, result)
    return result


PROJECTION_GRID_DEG = 0.25  # ~28 km, about the climate models' own resolution (20-51 km)
PROJECTION_DISK_TTL_DAYS = 180


def _projection_cell(lat: float, lon: float) -> tuple[float, float]:
    snap = lambda v: round(round(v / PROJECTION_GRID_DEG) * PROJECTION_GRID_DEG, 2)  # noqa: E731
    return snap(lat), snap(lon)


def _disk_cache_path(cell: tuple[float, float]):
    from pathlib import Path

    from app.config import get_settings

    return Path(get_settings().storage_dir) / "cache" / "projections" / f"{cell[0]}_{cell[1]}.json"


def _read_disk_cache(cell: tuple[float, float]) -> dict[str, Any] | None:
    import json

    path = _disk_cache_path(cell)
    try:
        saved = json.loads(path.read_text())
        age = datetime.now(timezone.utc) - datetime.fromisoformat(saved["saved_at"])
        return saved["data"] if age.days < PROJECTION_DISK_TTL_DAYS else None
    except (OSError, ValueError, KeyError):
        return None


def _write_disk_cache(cell: tuple[float, float], data: dict[str, Any]) -> None:
    import json

    path = _disk_cache_path(cell)
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps({"saved_at": datetime.now(timezone.utc).isoformat(), "data": data}))
    except OSError:
        pass  # caching is best effort


async def _climate_period(lat: float, lon: float, y0: int, y1: int) -> dict[str, Any]:
    res = await fetch("Open-Meteo", "https://climate-api.open-meteo.com/v1/climate", {
        "latitude": lat, "longitude": lon, "start_date": f"{y0}-01-01", "end_date": f"{y1}-12-31",
        "models": ",".join(PROJECTION_MODELS), "daily": "temperature_2m_mean,temperature_2m_max,precipitation_sum",
    }, timeout=90)
    return res.json()["daily"]


async def projection(lat: float, lon: float) -> dict[str, Any]:
    """Expected change from 1995-2014 to the 2040s, across several climate models.

    Open-Meteo counts long requests as many calls, so this downloads only the two periods it
    needs, shares results within a ~28 km grid cell, and keeps them on disk for 180 days.
    """
    cell = _projection_cell(lat, lon)
    if (hit := _projection_cache.get(cell)) is not None:
        return hit
    if (hit := _read_disk_cache(cell)) is not None:
        _projection_cache.set(cell, hit)
        return hit
    base_d, fut_d = await asyncio.gather(_climate_period(*cell, *BASELINE), _climate_period(*cell, *FUTURE))

    def stats(d: dict[str, Any], model: str, n_years: int) -> dict[str, float] | None:
        tm = [v for v in d.get(f"temperature_2m_mean_{model}", []) if v is not None]
        tx = [v for v in d.get(f"temperature_2m_max_{model}", []) if v is not None]
        pr = [v for v in d.get(f"precipitation_sum_{model}", []) if v is not None]
        if not tm or not pr:
            return None
        return {"temp": mean(tm), "rain": sum(pr) / n_years, "hot_days": sum(1 for v in tx if v >= 30) / n_years}

    per_model = []
    for model in PROJECTION_MODELS:
        base = stats(base_d, model, BASELINE[1] - BASELINE[0] + 1)
        fut = stats(fut_d, model, FUTURE[1] - FUTURE[0] + 1)
        if not base or not fut:
            continue
        per_model.append({
            "model": model,
            "temp_change_c": round(fut["temp"] - base["temp"], 2),
            "rain_change_pct": round((fut["rain"] - base["rain"]) / base["rain"] * 100, 1) if base["rain"] else None,
            "hot_days_per_year": {"baseline": round(base["hot_days"], 1), "future": round(fut["hot_days"], 1)},
        })
    if not per_model:
        raise UpstreamError("Open-Meteo", "no climate model data for this location")
    temps = [m["temp_change_c"] for m in per_model]
    rains = [m["rain_change_pct"] for m in per_model if m["rain_change_pct"] is not None]
    result = {
        "baseline": f"{BASELINE[0]}-{BASELINE[1]}",
        "future": f"{FUTURE[0]}-{FUTURE[1]}",
        "scenario": "high emissions (close to RCP8.5)",
        "grid_cell": {"latitude": cell[0], "longitude": cell[1], "size_km": 28},
        "temp_change_c": {"average": round(mean(temps), 1), "low": min(temps), "high": max(temps)},
        "rain_change_pct": {"average": round(mean(rains)), "low": min(rains), "high": max(rains)} if rains else None,
        "models": per_model,
        "note": "Projections from several climate models for the ~28 km area around the farm; the spread shows the "
                "uncertainty. Use as a guide for long-term planning (e.g. tree crops, varieties), not for this season.",
        "source": PROJECTION_SOURCE,
    }
    _projection_cache.set(cell, result)
    _write_disk_cache(cell, result)
    return result


async def outlook(lat: float, lon: float) -> dict[str, Any]:
    s, t, p = await asyncio.gather(seasonal(lat, lon), trend(lat, lon), projection(lat, lon), return_exceptions=True)
    errors = [str(e) for e in (s, t, p) if isinstance(e, Exception)]
    if len(errors) == 3:
        raise s if isinstance(s, UpstreamError) else UpstreamError("Climate outlook", errors[0])
    return {
        "location": {"latitude": lat, "longitude": lon},
        "seasonal_forecast": None if isinstance(s, Exception) else s,
        "climate_trend": None if isinstance(t, Exception) else {k: v for k, v in t.items() if k != "years"} | {"years": t["years"]},
        "climate_projection": None if isinstance(p, Exception) else p,
        "errors": errors,
    }
