from datetime import date, datetime, timedelta, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query

from app.security import get_current_user
from app.services import nasa_power, outlook, weather

router = APIRouter(prefix="/api/climate", tags=["climate"], dependencies=[Depends(get_current_user)])

Lat = Annotated[float, Query(ge=-90, le=90, description="Latitude in decimal degrees")]
Lon = Annotated[float, Query(ge=-180, le=180, description="Longitude in decimal degrees")]

HISTORY_START = date(1981, 1, 1)
HISTORY_MAX_DAYS = 366


@router.get("/current")
async def current(lat: Lat, lon: Lon) -> dict:
    """Current weather conditions (updated every 15 minutes)."""
    return await weather.current(lat, lon)


@router.get("/forecast")
async def forecast(lat: Lat, lon: Lon, days: Annotated[int, Query(ge=1, le=16)] = 7) -> dict:
    """Daily weather forecast for up to 16 days."""
    return await weather.forecast(lat, lon, days)


@router.get("/air-quality")
async def air_quality(lat: Lat, lon: Lon) -> dict:
    """Current air quality: AQI and pollutant levels (updated hourly)."""
    return await weather.air_quality(lat, lon)


@router.get("/history")
async def history(
    lat: Lat,
    lon: Lon,
    start: Annotated[date, Query(description="First day, YYYY-MM-DD (from 1981-01-01)")],
    end: Annotated[date | None, Query(description="Last day, YYYY-MM-DD (default: yesterday)")] = None,
) -> dict:
    """Daily historical climate data. The most recent few days may be null while NASA processes them."""
    today = datetime.now(timezone.utc).date()
    end = end or today - timedelta(days=1)
    if start < HISTORY_START:
        raise HTTPException(422, "start must be on or after 1981-01-01")
    if end > today:
        raise HTTPException(422, "end cannot be in the future")
    if end < start:
        raise HTTPException(422, "end must be on or after start")
    if (end - start).days + 1 > HISTORY_MAX_DAYS:
        raise HTTPException(422, f"Date range can be at most {HISTORY_MAX_DAYS} days")
    return await nasa_power.daily_history(lat, lon, start, end)


@router.get("/outlook")
async def climate_outlook(lat: Lat, lon: Lon) -> dict:
    """Seasonal forecast (next 6 months), climate trend since 1981, and climate change projection to the 2040s."""
    return await outlook.outlook(lat, lon)
