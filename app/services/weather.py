"""Live weather, forecast and air quality from Open-Meteo (https://open-meteo.com)."""

from typing import Any

from app.config import get_settings
from app.http import TTLCache, fetch

SOURCE = {
    "name": "Open-Meteo",
    "url": "https://open-meteo.com",
    "license": "CC BY 4.0",
    "attribution": "Weather data by Open-Meteo.com",
}
AQ_SOURCE = {
    **SOURCE,
    "attribution": "Air quality data by Open-Meteo.com (CAMS, Copernicus Atmosphere Monitoring Service)",
}

# WMO weather interpretation codes used by Open-Meteo.
WEATHER_CODES = {
    0: "Clear sky", 1: "Mainly clear", 2: "Partly cloudy", 3: "Overcast",
    45: "Fog", 48: "Depositing rime fog",
    51: "Light drizzle", 53: "Moderate drizzle", 55: "Dense drizzle",
    56: "Light freezing drizzle", 57: "Dense freezing drizzle",
    61: "Slight rain", 63: "Moderate rain", 65: "Heavy rain",
    66: "Light freezing rain", 67: "Heavy freezing rain",
    71: "Slight snowfall", 73: "Moderate snowfall", 75: "Heavy snowfall", 77: "Snow grains",
    80: "Slight rain showers", 81: "Moderate rain showers", 82: "Violent rain showers",
    85: "Slight snow showers", 86: "Heavy snow showers",
    95: "Thunderstorm", 96: "Thunderstorm with slight hail", 99: "Thunderstorm with heavy hail",
}

_current_cache = TTLCache(ttl=10 * 60)
_forecast_cache = TTLCache(ttl=30 * 60)
_aq_cache = TTLCache(ttl=30 * 60)


def describe(code: int | None) -> str | None:
    return None if code is None else WEATHER_CODES.get(code, "Unknown")


def _base(api: str) -> tuple[str, dict[str, Any]]:
    """Free host, or the paid customer host when OPEN_METEO_API_KEY is set."""
    key = get_settings().open_meteo_api_key
    host = f"customer-{api}.open-meteo.com" if key else f"{api}.open-meteo.com"
    return f"https://{host}/v1", ({"apikey": key} if key else {})


def _key(lat: float, lon: float, *extra: Any) -> tuple:
    # ~1 km grid so nearby requests share cached results.
    return (round(lat, 2), round(lon, 2), *extra)


def _location(data: dict[str, Any]) -> dict[str, Any]:
    return {
        "latitude": data.get("latitude"),
        "longitude": data.get("longitude"),
        "elevation_m": data.get("elevation"),
        "timezone": data.get("timezone"),
    }


CURRENT_VARS = (
    "temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,cloud_cover,"
    "pressure_msl,wind_speed_10m,wind_direction_10m,wind_gusts_10m,uv_index,is_day,weather_code"
)


async def current(lat: float, lon: float) -> dict[str, Any]:
    key = _key(lat, lon)
    if (hit := _current_cache.get(key)) is not None:
        return hit
    base, auth = _base("api")
    res = await fetch(
        "Open-Meteo",
        f"{base}/forecast",
        {"latitude": lat, "longitude": lon, "current": CURRENT_VARS, "timezone": "auto", **auth},
    )
    data = res.json()
    c = data["current"]
    result = {
        "location": _location(data),
        "time": c.get("time"),
        "conditions": {
            "temperature_c": c.get("temperature_2m"),
            "feels_like_c": c.get("apparent_temperature"),
            "humidity_pct": c.get("relative_humidity_2m"),
            "precipitation_mm": c.get("precipitation"),
            "cloud_cover_pct": c.get("cloud_cover"),
            "pressure_hpa": c.get("pressure_msl"),
            "wind_speed_kmh": c.get("wind_speed_10m"),
            "wind_direction_deg": c.get("wind_direction_10m"),
            "wind_gusts_kmh": c.get("wind_gusts_10m"),
            "uv_index": c.get("uv_index"),
            "is_day": bool(c.get("is_day")) if c.get("is_day") is not None else None,
            "weather_code": c.get("weather_code"),
            "description": describe(c.get("weather_code")),
        },
        "source": SOURCE,
    }
    _current_cache.set(key, result)
    return result


DAILY_VARS = (
    "weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,"
    "precipitation_probability_max,wind_speed_10m_max,uv_index_max,sunrise,sunset"
)


async def forecast(lat: float, lon: float, days: int) -> dict[str, Any]:
    key = _key(lat, lon, days)
    if (hit := _forecast_cache.get(key)) is not None:
        return hit
    base, auth = _base("api")
    res = await fetch(
        "Open-Meteo",
        f"{base}/forecast",
        {"latitude": lat, "longitude": lon, "daily": DAILY_VARS, "forecast_days": days, "timezone": "auto", **auth},
    )
    data = res.json()
    d = data["daily"]
    out_days = []
    for i, date in enumerate(d.get("time", [])):
        code = d["weather_code"][i]
        out_days.append(
            {
                "date": date,
                "temp_max_c": d["temperature_2m_max"][i],
                "temp_min_c": d["temperature_2m_min"][i],
                "precipitation_mm": d["precipitation_sum"][i],
                "precipitation_probability_pct": d["precipitation_probability_max"][i],
                "wind_speed_max_kmh": d["wind_speed_10m_max"][i],
                "uv_index_max": d["uv_index_max"][i],
                "sunrise": d["sunrise"][i],
                "sunset": d["sunset"][i],
                "weather_code": code,
                "description": describe(code),
            }
        )
    result = {"location": _location(data), "days": out_days, "source": SOURCE}
    _forecast_cache.set(key, result)
    return result


AQ_VARS = (
    "us_aqi,european_aqi,pm2_5,pm10,carbon_monoxide,nitrogen_dioxide,"
    "sulphur_dioxide,ozone,dust,uv_index"
)


def us_aqi_category(aqi: float | None) -> str | None:
    if aqi is None:
        return None
    for limit, label in (
        (50, "Good"),
        (100, "Moderate"),
        (150, "Unhealthy for sensitive groups"),
        (200, "Unhealthy"),
        (300, "Very unhealthy"),
    ):
        if aqi <= limit:
            return label
    return "Hazardous"


async def air_quality(lat: float, lon: float) -> dict[str, Any]:
    key = _key(lat, lon)
    if (hit := _aq_cache.get(key)) is not None:
        return hit
    base, auth = _base("air-quality-api")
    res = await fetch(
        "Open-Meteo",
        f"{base}/air-quality",
        {"latitude": lat, "longitude": lon, "current": AQ_VARS, "timezone": "auto", **auth},
    )
    data = res.json()
    c = data["current"]
    result = {
        "location": _location(data),
        "time": c.get("time"),
        "us_aqi": c.get("us_aqi"),
        "us_aqi_category": us_aqi_category(c.get("us_aqi")),
        "european_aqi": c.get("european_aqi"),
        "uv_index": c.get("uv_index"),
        "pollutants_ugm3": {
            "pm2_5": c.get("pm2_5"),
            "pm10": c.get("pm10"),
            "carbon_monoxide": c.get("carbon_monoxide"),
            "nitrogen_dioxide": c.get("nitrogen_dioxide"),
            "sulphur_dioxide": c.get("sulphur_dioxide"),
            "ozone": c.get("ozone"),
            "dust": c.get("dust"),
        },
        "source": AQ_SOURCE,
    }
    _aq_cache.set(key, result)
    return result


_soil_cache = TTLCache(ttl=30 * 60)

SOIL_CURRENT = (
    "soil_temperature_0cm,soil_temperature_6cm,soil_temperature_18cm,"
    "soil_moisture_0_to_1cm,soil_moisture_1_to_3cm,soil_moisture_3_to_9cm,"
    "soil_moisture_9_to_27cm,soil_moisture_27_to_81cm"
)


async def soil_conditions(lat: float, lon: float) -> dict[str, Any]:
    """Modelled soil moisture/temperature now, plus evapotranspiration and rain for 7 days."""
    key = _key(lat, lon)
    if (hit := _soil_cache.get(key)) is not None:
        return hit
    base, auth = _base("api")
    res = await fetch(
        "Open-Meteo",
        f"{base}/forecast",
        {"latitude": lat, "longitude": lon, "current": SOIL_CURRENT,
         "daily": "et0_fao_evapotranspiration,precipitation_sum", "forecast_days": 7,
         "timezone": "auto", **auth},
    )
    data = res.json()
    c, d = data.get("current", {}), data.get("daily", {})
    et0 = [v for v in d.get("et0_fao_evapotranspiration", []) if v is not None]
    rain = [v for v in d.get("precipitation_sum", []) if v is not None]
    result = {
        "location": _location(data),
        "time": c.get("time"),
        "soil_temperature_c": {"0cm": c.get("soil_temperature_0cm"), "6cm": c.get("soil_temperature_6cm"),
                               "18cm": c.get("soil_temperature_18cm")},
        "soil_moisture_m3_m3": {
            "0-1cm": c.get("soil_moisture_0_to_1cm"), "1-3cm": c.get("soil_moisture_1_to_3cm"),
            "3-9cm": c.get("soil_moisture_3_to_9cm"), "9-27cm": c.get("soil_moisture_9_to_27cm"),
            "27-81cm": c.get("soil_moisture_27_to_81cm"),
        },
        "next_7_days": {
            "evapotranspiration_mm": round(sum(et0), 1) if et0 else None,
            "rain_mm": round(sum(rain), 1) if rain else None,
            "water_balance_mm": round(sum(rain) - sum(et0), 1) if et0 and rain else None,
        },
        "source": SOURCE,
    }
    _soil_cache.set(key, result)
    return result
