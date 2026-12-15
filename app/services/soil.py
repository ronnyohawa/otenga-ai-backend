"""Soil properties from ISRIC SoilGrids (250 m global soil maps, https://soilgrids.org).

The SoilGrids point API is paused, so this reads the same maps through ISRIC's WCS map
service: it fetches a ~2 km square around the point and takes the median of valid cells.
"""

import asyncio
import io
import statistics
from typing import Any

import numpy as np
import tifffile

from app.http import TTLCache, UpstreamError, fetch

SOURCE = {
    "name": "ISRIC SoilGrids",
    "url": "https://soilgrids.org",
    "license": "CC BY 4.0",
    "attribution": "Soil data: SoilGrids 2.0, ISRIC - World Soil Information",
}

WCS = "https://maps.isric.org/mapserv"

# name -> (our field, divisor to convert the stored integer to the unit, unit)
PROPERTIES = {
    "phh2o": ("ph", 10, "pH"),
    "soc": ("organic_carbon_g_kg", 10, "g/kg"),
    "nitrogen": ("nitrogen_g_kg", 100, "g/kg"),
    "cec": ("cec_cmol_kg", 10, "cmol(c)/kg"),
    "clay": ("clay_pct", 10, "%"),
    "sand": ("sand_pct", 10, "%"),
    "silt": ("silt_pct", 10, "%"),
    "bdod": ("bulk_density_g_cm3", 100, "g/cm³"),
}
DEPTHS = {"0-5cm": 5, "5-15cm": 10, "15-30cm": 15}  # label -> thickness for weighting
HALF_BOX_DEG = 0.01  # ~1.1 km each way

_cache = TTLCache(ttl=30 * 24 * 3600, max_items=500)  # soil maps don't change
_limit = asyncio.Semaphore(6)  # be gentle with ISRIC's servers


async def _cell_median(prop: str, depth: str, lat: float, lon: float) -> float | None:
    params = {
        "map": f"/map/{prop}.map",
        "SERVICE": "WCS", "VERSION": "2.0.1", "REQUEST": "GetCoverage",
        "COVERAGEID": f"{prop}_{depth}_mean", "FORMAT": "GEOTIFF_INT16",
        "SUBSETTINGCRS": "http://www.opengis.net/def/crs/EPSG/0/4326",
        "OUTPUTCRS": "http://www.opengis.net/def/crs/EPSG/0/4326",
    }
    # SUBSET is repeated, so build the query string by hand for those two
    subset = (
        f"&SUBSET=long({lon - HALF_BOX_DEG:.5f},{lon + HALF_BOX_DEG:.5f})"
        f"&SUBSET=lat({lat - HALF_BOX_DEG:.5f},{lat + HALF_BOX_DEG:.5f})"
    )
    from urllib.parse import urlencode

    async with _limit:
        res = await fetch("ISRIC SoilGrids", f"{WCS}?{urlencode(params)}{subset}")
    if not res.headers.get("content-type", "").startswith("image/tiff"):
        raise UpstreamError("ISRIC SoilGrids", f"unexpected response: {res.text[:200]}")
    try:
        arr = tifffile.imread(io.BytesIO(res.content))
    except Exception as err:  # malformed TIFF
        raise UpstreamError("ISRIC SoilGrids", f"could not read map data: {err}") from err
    valid = arr[(arr > 0) & (arr != -32768)]
    return float(np.median(valid)) if valid.size else None


def texture_class(clay: float | None, sand: float | None, silt: float | None) -> str | None:
    """USDA soil texture class from clay/sand/silt percentages."""
    if None in (clay, sand, silt):
        return None
    if silt + 1.5 * clay < 15:
        return "sand"
    if silt + 1.5 * clay < 30:
        return "loamy sand"
    if (7 <= clay < 20 and sand > 52 and silt + 2 * clay >= 30) or (clay < 7 and silt < 50 and silt + 2 * clay >= 30):
        return "sandy loam"
    if 7 <= clay < 27 and 28 <= silt < 50 and sand <= 52:
        return "loam"
    if (silt >= 50 and 12 <= clay < 27) or (50 <= silt < 80 and clay < 12):
        return "silt loam"
    if silt >= 80 and clay < 12:
        return "silt"
    if 20 <= clay < 35 and silt < 28 and sand > 45:
        return "sandy clay loam"
    if 27 <= clay < 40 and 20 < sand <= 45:
        return "clay loam"
    if 27 <= clay < 40 and sand <= 20:
        return "silty clay loam"
    if clay >= 35 and sand > 45:
        return "sandy clay"
    if clay >= 40 and silt >= 40:
        return "silty clay"
    if clay >= 40 and sand <= 45 and silt < 40:
        return "clay"
    return None


async def properties(lat: float, lon: float) -> dict[str, Any]:
    key = (round(lat, 3), round(lon, 3))
    if (hit := _cache.get(key)) is not None:
        return hit

    jobs = [(p, d) for p in PROPERTIES for d in DEPTHS]
    raw = await asyncio.gather(*(_cell_median(p, d, lat, lon) for p, d in jobs), return_exceptions=True)
    errors = [r for r in raw if isinstance(r, Exception)]
    if len(errors) == len(raw):
        raise errors[0]

    by_depth: dict[str, dict[str, float | None]] = {d: {} for d in DEPTHS}
    for (prop, depth), value in zip(jobs, raw):
        field, divisor, _ = PROPERTIES[prop]
        by_depth[depth][field] = None if isinstance(value, Exception) or value is None else round(value / divisor, 2)

    # Depth-weighted average over 0-30 cm (the main root zone for most crops)
    topsoil: dict[str, float | None] = {}
    for field, *_ in PROPERTIES.values():
        pairs = [(by_depth[d][field], w) for d, w in DEPTHS.items() if by_depth[d][field] is not None]
        topsoil[field] = round(sum(v * w for v, w in pairs) / sum(w for _, w in pairs), 2) if pairs else None
    topsoil["texture"] = texture_class(topsoil["clay_pct"], topsoil["sand_pct"], topsoil["silt_pct"])

    has_data = any(v is not None for v in topsoil.values())
    result = {
        "location": {"latitude": lat, "longitude": lon},
        "available": has_data,
        "note": None if has_data else "No soil map data here (e.g. towns, water or rock are not mapped).",
        "topsoil_0_30cm": topsoil,
        "by_depth": [{"depth": d, **by_depth[d]} for d in DEPTHS],
        "units": {field: unit for field, _, unit in PROPERTIES.values()},
        "source": SOURCE,
    }
    if not errors:  # don't cache partial results
        _cache.set(key, result)
    return result
