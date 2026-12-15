import asyncio
from typing import Annotated

from fastapi import APIRouter, Depends, Query

from app.http import UpstreamError
from app.security import get_current_user
from app.services import soil, weather

router = APIRouter(prefix="/api/soil", tags=["soil"], dependencies=[Depends(get_current_user)])


@router.get("")
async def soil_data(
    lat: Annotated[float, Query(ge=-90, le=90)],
    lon: Annotated[float, Query(ge=-180, le=180)],
) -> dict:
    """Soil properties (pH, carbon, nitrogen, texture...) and current soil moisture/temperature."""
    props, live = await asyncio.gather(soil.properties(lat, lon), weather.soil_conditions(lat, lon),
                                       return_exceptions=True)
    if isinstance(props, Exception) and isinstance(live, Exception):
        raise props if isinstance(props, UpstreamError) else live
    return {
        "properties": None if isinstance(props, Exception) else props,
        "conditions": None if isinstance(live, Exception) else live,
        "errors": [str(e) for e in (props, live) if isinstance(e, Exception)],
    }
