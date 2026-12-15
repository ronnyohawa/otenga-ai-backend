from datetime import date, datetime, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Response

from app.security import get_current_user
from app.services import gibs

router = APIRouter(prefix="/api/satellite", tags=["satellite"], dependencies=[Depends(get_current_user)])

EARLIEST = date(2000, 1, 1)


@router.get("/layers")
async def layers() -> dict:
    """Available satellite layers, with their latest date and map tile URL."""
    return {"layers": await gibs.list_layers(), "source": gibs.SOURCE}


@router.get(
    "/image",
    response_class=Response,
    responses={200: {"content": {"image/jpeg": {}, "image/png": {}}, "description": "The satellite image"}},
)
async def image(
    lat: Annotated[float, Query(ge=-85, le=85, description="Latitude of the image centre")],
    lon: Annotated[float, Query(ge=-180, le=180, description="Longitude of the image centre")],
    layer: Annotated[str, Query(description="Layer id from /api/satellite/layers")] = "true_color",
    date_: Annotated[date | None, Query(alias="date", description="YYYY-MM-DD (default: latest)")] = None,
    size_km: Annotated[float, Query(ge=5, le=2000, description="Width of the area shown, in km")] = 200,
    width: Annotated[int, Query(ge=128, le=2048, description="Image width and height, in pixels")] = 768,
) -> Response:
    """A square satellite image centred on a point."""
    lyr = gibs.LAYERS.get(layer)
    if lyr is None:
        raise HTTPException(422, f"Unknown layer '{layer}'. Options: {', '.join(gibs.LAYERS)}")
    if date_ is None:
        date_ = (await gibs.latest_dates())[lyr.id]
    today = datetime.now(timezone.utc).date()
    if not EARLIEST <= date_ <= today:
        raise HTTPException(422, f"date must be between {EARLIEST} and today")

    content = await gibs.image(lyr, lat, lon, date_, size_km, width)
    return Response(
        content=content,
        media_type=lyr.format,
        headers={
            "Cache-Control": "private, max-age=3600",
            "X-Imagery-Layer": lyr.id,
            "X-Imagery-Date": date_.isoformat(),
            "X-Imagery-Source": "NASA GIBS",
            "Access-Control-Expose-Headers": "X-Imagery-Layer, X-Imagery-Date, X-Imagery-Source",
        },
    )
