"""Daily historical climate data from NASA POWER (https://power.larc.nasa.gov)."""

from datetime import date, datetime
from typing import Any

from app.http import TTLCache, UpstreamError, fetch

SOURCE = {
    "name": "NASA POWER",
    "url": "https://power.larc.nasa.gov",
    "license": "Open data (NASA)",
    "attribution": "Data from the NASA Langley Research Center (LaRC) POWER Project, funded through the NASA Earth Science/Applied Science Program.",
}

URL = "https://power.larc.nasa.gov/api/temporal/daily/point"

# Our field name -> NASA POWER parameter
PARAMS = {
    "temp_avg_c": "T2M",
    "temp_max_c": "T2M_MAX",
    "temp_min_c": "T2M_MIN",
    "precipitation_mm": "PRECTOTCORR",
    "humidity_pct": "RH2M",
    "wind_speed_ms": "WS2M",
    "solar_kwh_m2": "ALLSKY_SFC_SW_DWN",
}

_cache = TTLCache(ttl=24 * 60 * 60, max_items=200)


async def daily_history(lat: float, lon: float, start: date, end: date) -> dict[str, Any]:
    key = (round(lat, 2), round(lon, 2), start, end)
    if (hit := _cache.get(key)) is not None:
        return hit
    res = await fetch(
        "NASA POWER",
        URL,
        {
            "parameters": ",".join(PARAMS.values()),
            "community": "RE",  # RE community reports solar in kWh/m²/day
            "latitude": lat,
            "longitude": lon,
            "start": start.strftime("%Y%m%d"),
            "end": end.strftime("%Y%m%d"),
            "format": "JSON",
        },
    )
    data = res.json()
    try:
        series = data["properties"]["parameter"]
        fill = data.get("header", {}).get("fill_value", -999.0)
    except (KeyError, TypeError) as err:
        raise UpstreamError("NASA POWER", "unexpected response format") from err

    def value(param: str, day: str) -> float | None:
        v = series.get(param, {}).get(day)
        return None if v is None or v == fill else v

    days = []
    for day in sorted(series.get("T2M", {})):
        row: dict[str, Any] = {"date": datetime.strptime(day, "%Y%m%d").date().isoformat()}
        for field, param in PARAMS.items():
            row[field] = value(param, day)
        days.append(row)

    coords = data.get("geometry", {}).get("coordinates", [lon, lat, None])
    result = {
        "location": {"latitude": lat, "longitude": lon, "elevation_m": coords[2] if len(coords) > 2 else None},
        "start": start.isoformat(),
        "end": end.isoformat(),
        "days": days,
        "source": SOURCE,
    }
    _cache.set(key, result)
    return result
