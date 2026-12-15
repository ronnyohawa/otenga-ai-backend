"""Satellite imagery from NASA GIBS (https://earthdata.nasa.gov/gibs)."""

import math
import re
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from typing import Any

from app.http import TTLCache, UpstreamError, fetch

SOURCE = {
    "name": "NASA GIBS",
    "url": "https://earthdata.nasa.gov/gibs",
    "license": "Open data (NASA)",
    "attribution": "We acknowledge the use of imagery provided by services from NASA's Global Imagery Browse Services (GIBS), part of NASA's Earth Science Data and Information System (ESDIS).",
}

WMS_URL = "https://gibs.earthdata.nasa.gov/wms/epsg3857/best/wms.cgi"
WMTS_CAPS_URL = "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/wmts.cgi?SERVICE=WMTS&REQUEST=GetCapabilities"
TILE_URL = "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/{layer}/default/{date}/{matrix}/{{z}}/{{y}}/{{x}}.{ext}"


@dataclass(frozen=True)
class Layer:
    id: str
    gibs_id: str
    title: str
    description: str
    category: str
    format: str  # image/jpeg or image/png
    tile_matrix: str | None  # None = no raster map tiles for this layer
    opaque: bool

    @property
    def max_zoom(self) -> int | None:
        if self.tile_matrix is None:
            return None
        return int(self.tile_matrix.rsplit("Level", 1)[1]) - 1


LAYERS: dict[str, Layer] = {
    l.id: l
    for l in [
        Layer(
            "true_color", "VIIRS_NOAA21_CorrectedReflectance_TrueColor",
            "True color",
            "Natural-colour view of the Earth, like a photo from space (VIIRS, NOAA-21 satellite, ~250 m). Updated daily.",
            "imagery", "image/jpeg", "GoogleMapsCompatible_Level9", True,
        ),
        Layer(
            "false_color", "VIIRS_NOAA21_CorrectedReflectance_BandsM11-I2-I1",
            "False color (vegetation and burn scars)",
            "Vegetation shows bright green, burn scars red-brown, water dark blue, clouds white or cyan (VIIRS, NOAA-21, ~250 m). Updated daily.",
            "imagery", "image/jpeg", "GoogleMapsCompatible_Level9", True,
        ),
        Layer(
            "land_surface_temperature", "VIIRS_NOAA21_Land_Surface_Temp_Day",
            "Land surface temperature (day)",
            "Daytime temperature of the ground surface (VIIRS, NOAA-21, ~1 km). Transparent where clouds block the view. Updated daily.",
            "climate", "image/png", "GoogleMapsCompatible_Level7", False,
        ),
        Layer(
            "vegetation_ndvi", "VIIRS_NOAA21_NDVI_8Day",
            "Vegetation health (NDVI)",
            "How green and dense vegetation is, averaged over 8 days; darker green means healthier vegetation (VIIRS, NOAA-21, ~500 m).",
            "climate", "image/png", "GoogleMapsCompatible_Level8", False,
        ),
        Layer(
            "precipitation", "IMERG_Precipitation_Rate",
            "Precipitation rate",
            "Rain and snow rate from the GPM satellite constellation (IMERG, ~10 km). Updated daily, about 1 to 2 days behind.",
            "climate", "image/png", "GoogleMapsCompatible_Level6", False,
        ),
        Layer(
            "soil_moisture", "SMAP_L4_Analyzed_Surface_Soil_Moisture",
            "Surface soil moisture",
            "Water content of the top 5 cm of soil (SMAP Level 4 model, ~9 km). About 3 days behind.",
            "climate", "image/png", "GoogleMapsCompatible_Level6", False,
        ),
        Layer(
            "aerosols", "VIIRS_NOAA21_AOD_Deep_Blue_Land_Ocean",
            "Aerosols (dust, smoke, haze)",
            "Aerosol optical depth: higher values mean more dust, smoke or pollution in the air (VIIRS, NOAA-21, ~6 km). Updated daily.",
            "air", "image/png", "GoogleMapsCompatible_Level6", False,
        ),
        Layer(
            "fires", "VIIRS_NOAA20_Thermal_Anomalies_375m_All",
            "Active fires",
            "Fires and other hot spots detected by satellite (VIIRS, NOAA-20, 375 m). Updated several times a day. Available as images only, not map tiles.",
            "hazards", "image/png", None, False,
        ),
        Layer(
            "sea_surface_temperature", "GHRSST_L4_MUR_Sea_Surface_Temperature",
            "Sea surface temperature",
            "Ocean surface temperature (GHRSST MUR, ~1 km). About 2 days behind.",
            "climate", "image/png", "GoogleMapsCompatible_Level7", False,
        ),
    ]
}

_latest_cache = TTLCache(ttl=6 * 60 * 60, max_items=1)
_image_cache = TTLCache(ttl=6 * 60 * 60, max_items=100)


def _yesterday() -> date:
    return datetime.now(timezone.utc).date() - timedelta(days=1)


async def latest_dates() -> dict[str, date]:
    """Most recent complete day of imagery for each layer."""
    found = await _capabilities_dates()
    # GIBS lists today as the default even before the satellites have covered most of
    # the Earth, so cap at yesterday to get a complete day.
    return {lid: min(found.get(lid, _yesterday()), _yesterday()) for lid in LAYERS}


async def _capabilities_dates() -> dict[str, date]:
    """Default date per layer from GIBS capabilities (cached 6 hours)."""
    if (hit := _latest_cache.get("latest")) is not None:
        return hit
    wanted = {l.gibs_id: l.id for l in LAYERS.values()}
    found: dict[str, date] = {}
    try:
        xml = (await fetch("NASA GIBS", WMTS_CAPS_URL)).text
        for block in re.findall(r"<Layer>.*?</Layer>", xml, re.S):
            ident = re.search(r"<ows:Identifier>([^<]+)</ows:Identifier>", block)
            default = re.search(r"<Default>(\d{4}-\d{2}-\d{2})", block)
            if ident and default and ident.group(1) in wanted:
                found[wanted[ident.group(1)]] = date.fromisoformat(default.group(1))
    except UpstreamError:
        pass  # fall back to yesterday below; don't cache the failure
    if found:
        _latest_cache.set("latest", found)
    return found


def tile_url(layer: Layer, day: date) -> str | None:
    if layer.tile_matrix is None:
        return None
    ext = "jpg" if layer.format == "image/jpeg" else "png"
    return TILE_URL.format(layer=layer.gibs_id, date=day.isoformat(), matrix=layer.tile_matrix, ext=ext)


async def list_layers() -> list[dict[str, Any]]:
    latest = await latest_dates()
    return [
        {
            "id": l.id,
            "title": l.title,
            "description": l.description,
            "category": l.category,
            "latest_date": latest[l.id].isoformat(),
            "format": l.format,
            "opaque": l.opaque,
            "tile_url": tile_url(l, latest[l.id]),
            "max_zoom": l.max_zoom,
        }
        for l in LAYERS.values()
    ]


R = 6378137.0  # Web Mercator earth radius (m)


def mercator_bbox(lat: float, lon: float, size_km: float) -> tuple[float, float, float, float]:
    """Square box of about size_km x size_km on the ground, centred on lat/lon, in EPSG:3857 metres."""
    x = R * math.radians(lon)
    y = R * math.log(math.tan(math.pi / 4 + math.radians(lat) / 2))
    half = (size_km * 1000 / 2) / math.cos(math.radians(lat))
    return (x - half, y - half, x + half, y + half)


async def image(layer: Layer, lat: float, lon: float, day: date, size_km: float, width: int) -> bytes:
    key = (layer.id, round(lat, 3), round(lon, 3), day, size_km, width)
    if (hit := _image_cache.get(key)) is not None:
        return hit
    bbox = mercator_bbox(lat, lon, size_km)
    res = await fetch(
        "NASA GIBS",
        WMS_URL,
        {
            "SERVICE": "WMS",
            "REQUEST": "GetMap",
            "VERSION": "1.3.0",
            "LAYERS": layer.gibs_id,
            "CRS": "EPSG:3857",
            "BBOX": ",".join(f"{v:.2f}" for v in bbox),
            "WIDTH": width,
            "HEIGHT": width,
            "FORMAT": layer.format,
            "TRANSPARENT": "TRUE" if layer.format == "image/png" else "FALSE",
            "TIME": day.isoformat(),
        },
    )
    if not res.headers.get("content-type", "").startswith("image/"):
        # GIBS reports WMS errors as XML with HTTP 200
        raise UpstreamError("NASA GIBS", f"no image returned: {res.text[:200]}")
    _image_cache.set(key, res.content)
    return res.content
