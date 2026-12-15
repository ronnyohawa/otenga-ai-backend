"""Satellite images of a farm with its location (and boundary) drawn on, for the model and the app."""

import io
import math
from dataclasses import dataclass
from datetime import date
from typing import Any

from PIL import Image, ImageDraw, ImageOps

from app.services import gibs

IMG_PX = 640


@dataclass
class FarmImage:
    title: str
    caption: str
    layer: str | None
    date: date | None
    jpeg: bytes
    kind: str = "satellite"  # satellite | photo


def _to_px(lat: float, lon: float, bbox: tuple[float, float, float, float]) -> tuple[float, float]:
    x = gibs.R * math.radians(lon)
    y = gibs.R * math.log(math.tan(math.pi / 4 + math.radians(lat) / 2))
    minx, miny, maxx, maxy = bbox
    return (x - minx) / (maxx - minx) * IMG_PX, (maxy - y) / (maxy - miny) * IMG_PX


def _annotate(img: Image.Image, lat: float, lon: float, size_km: float, boundary: dict[str, Any] | None) -> Image.Image:
    img = img.convert("RGB")
    draw = ImageDraw.Draw(img)
    bbox = gibs.mercator_bbox(lat, lon, size_km)
    ring = (boundary or {}).get("coordinates", [[]])[0] if boundary else []
    if len(ring) >= 4:
        pts = [_to_px(p[1], p[0], bbox) for p in ring]
        draw.line(pts, fill=(255, 40, 40), width=3, joint="curve")
    cx, cy = _to_px(lat, lon, bbox)
    r = 9
    draw.ellipse((cx - r, cy - r, cx + r, cy + r), outline=(255, 255, 255), width=4)
    draw.ellipse((cx - r, cy - r, cx + r, cy + r), outline=(255, 40, 40), width=2)
    # scale bar: 1 km
    px_per_km = IMG_PX / size_km
    x0, y0 = 16, IMG_PX - 20
    draw.rectangle((x0 - 4, y0 - 18, x0 + px_per_km + 34, y0 + 8), fill=(0, 0, 0))
    draw.line((x0, y0, x0 + px_per_km, y0), fill=(255, 255, 255), width=3)
    draw.text((x0 + px_per_km + 6, y0 - 12), "1 km", fill=(255, 255, 255))
    return img


def _jpeg(img: Image.Image) -> bytes:
    buf = io.BytesIO()
    img.save(buf, "JPEG", quality=85)
    return buf.getvalue()


async def satellite_images(
    lat: float, lon: float, boundary: dict[str, Any] | None = None, size_km: float = 8.0
) -> tuple[list[FarmImage], list[str]]:
    """True colour, vegetation (NDVI) and land temperature around the farm. Returns (images, errors)."""
    latest = await gibs.latest_dates()
    images: list[FarmImage] = []
    errors: list[str] = []

    async def get(layer_id: str) -> Image.Image | None:
        layer = gibs.LAYERS[layer_id]
        try:
            raw = await gibs.image(layer, lat, lon, latest[layer_id], size_km, IMG_PX)
            return Image.open(io.BytesIO(raw))
        except Exception as err:  # one missing layer shouldn't stop the analysis
            errors.append(f"{layer.title}: {err}")
            return None

    base = await get("true_color")
    if base is not None:
        images.append(FarmImage(
            "True colour satellite view",
            f"Natural colour, {size_km:g} km across, centred on the farm (red circle). White patches are clouds.",
            "true_color", latest["true_color"], _jpeg(_annotate(base, lat, lon, size_km, boundary)),
        ))

    for layer_id, title, caption in [
        ("vegetation_ndvi", "Vegetation health (NDVI)",
         "8-day vegetation index over the satellite view: dark green = dense healthy vegetation, "
         "pale green/beige = sparse or stressed vegetation or bare soil."),
        ("land_surface_temperature", "Land surface temperature (day)",
         "Daytime ground temperature over the satellite view: yellow = cooler, orange/red = hotter. "
         "Gaps are clouds."),
    ]:
        overlay = await get(layer_id)
        if overlay is None:
            continue
        background = ImageOps.grayscale(base.convert("RGB")).convert("RGBA") if base else Image.new("RGBA", (IMG_PX, IMG_PX), "black")
        merged = Image.alpha_composite(background, overlay.convert("RGBA").resize(background.size))
        images.append(FarmImage(title, caption, layer_id, latest[layer_id],
                                _jpeg(_annotate(merged, lat, lon, size_km, boundary))))
    return images, errors


def photo_for_model(data: bytes, max_px: int = 1024) -> bytes:
    """Shrink a farmer's photo so it is quick for the model to read."""
    with Image.open(io.BytesIO(data)) as img:
        img = ImageOps.exif_transpose(img).convert("RGB")
        img.thumbnail((max_px, max_px))
        return _jpeg(img)
