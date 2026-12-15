"""Climate and satellite endpoints, with external APIs replaced by fake responses."""

import json

import httpx
import pytest

from app import http
from app.services import gibs, nasa_power, weather

JPEG = b"\xff\xd8\xff\xe0fake-jpeg"


def fake_upstream(request: httpx.Request) -> httpx.Response:
    url = str(request.url)
    if "air-quality" in url:
        return httpx.Response(200, json={
            "latitude": -1.3, "longitude": 36.8, "elevation": 1668, "timezone": "Africa/Nairobi",
            "current": {"time": "2026-12-15T12:00", "us_aqi": 120, "european_aqi": 61, "pm2_5": 7.7, "pm10": 9.0,
                        "carbon_monoxide": 286, "nitrogen_dioxide": 1.4, "sulphur_dioxide": 3.6, "ozone": 122,
                        "dust": 2, "uv_index": 9},
        })
    if "open-meteo.com/v1/forecast" in url and "daily=" in url:
        return httpx.Response(200, json={
            "latitude": -1.3, "longitude": 36.8, "elevation": 1668, "timezone": "Africa/Nairobi",
            "daily": {"time": ["2026-12-15"], "weather_code": [80], "temperature_2m_max": [27.5],
                      "temperature_2m_min": [14.7], "precipitation_sum": [4.7],
                      "precipitation_probability_max": [96], "wind_speed_10m_max": [19.0],
                      "uv_index_max": [9.2], "sunrise": ["2026-12-15T06:21"], "sunset": ["2026-12-15T18:33"]},
        })
    if "open-meteo.com/v1/forecast" in url:
        return httpx.Response(200, json={
            "latitude": -1.3, "longitude": 36.8, "elevation": 1668, "timezone": "Africa/Nairobi",
            "current": {"time": "2026-12-15T12:15", "temperature_2m": 26.4, "apparent_temperature": 26.7,
                        "relative_humidity_2m": 32, "precipitation": 0, "cloud_cover": 0, "pressure_msl": 1014,
                        "wind_speed_10m": 12.9, "wind_direction_10m": 48, "wind_gusts_10m": 33.5,
                        "uv_index": 9.2, "is_day": 1, "weather_code": 0},
        })
    if "power.larc.nasa.gov" in url:
        return httpx.Response(200, json={
            "geometry": {"coordinates": [36.82, -1.29, 1642.2]},
            "header": {"fill_value": -999.0},
            "properties": {"parameter": {
                "T2M": {"20261201": 22.5, "20261202": 21.7},
                "T2M_MAX": {"20261201": 30.1, "20261202": 28.0},
                "T2M_MIN": {"20261201": 16.9, "20261202": 16.7},
                "PRECTOTCORR": {"20261201": 0.3, "20261202": 2.2},
                "RH2M": {"20261201": 64.9, "20261202": 71.3},
                "WS2M": {"20261201": 3.4, "20261202": 3.3},
                "ALLSKY_SFC_SW_DWN": {"20261201": 6.58, "20261202": -999.0},
            }},
        })
    if "wmts.cgi" in url:  # capabilities
        return httpx.Response(200, text=(
            "<Capabilities><Layer><ows:Identifier>VIIRS_NOAA21_CorrectedReflectance_TrueColor</ows:Identifier>"
            "<Dimension><Default>2026-12-10</Default></Dimension></Layer></Capabilities>"
        ))
    if "wms.cgi" in url:
        return httpx.Response(200, content=JPEG, headers={"content-type": "image/jpeg"})
    return httpx.Response(404)


@pytest.fixture(autouse=True)
def fake_http():
    for cache in (weather._current_cache, weather._forecast_cache, weather._aq_cache,
                  nasa_power._cache, gibs._latest_cache, gibs._image_cache):
        cache.clear()
    http.set_client(httpx.AsyncClient(transport=httpx.MockTransport(fake_upstream)))
    yield
    http.set_client(None)


Q = {"lat": -1.2921, "lon": 36.8219}


@pytest.mark.parametrize("path", ["/api/climate/current", "/api/climate/forecast", "/api/climate/air-quality",
                                  "/api/satellite/layers", "/api/satellite/image"])
def test_requires_login(client, path):
    assert client.get(path, params=Q).status_code == 401


def test_current(client, auth_headers):
    r = client.get("/api/climate/current", params=Q, headers=auth_headers)
    assert r.status_code == 200
    body = r.json()
    assert body["conditions"]["temperature_c"] == 26.4
    assert body["conditions"]["description"] == "Clear sky"
    assert body["conditions"]["is_day"] is True
    assert body["source"]["name"] == "Open-Meteo"


def test_forecast(client, auth_headers):
    r = client.get("/api/climate/forecast", params={**Q, "days": 1}, headers=auth_headers)
    assert r.status_code == 200
    day = r.json()["days"][0]
    assert day == {**day, "date": "2026-12-15", "precipitation_probability_pct": 96,
                   "description": "Slight rain showers"}


def test_forecast_days_limit(client, auth_headers):
    assert client.get("/api/climate/forecast", params={**Q, "days": 17}, headers=auth_headers).status_code == 422


def test_air_quality(client, auth_headers):
    body = client.get("/api/climate/air-quality", params=Q, headers=auth_headers).json()
    assert body["us_aqi"] == 120
    assert body["us_aqi_category"] == "Unhealthy for sensitive groups"
    assert body["pollutants_ugm3"]["pm2_5"] == 7.7


def test_history_turns_missing_values_into_null(client, auth_headers):
    r = client.get("/api/climate/history", params={**Q, "start": "2026-12-01", "end": "2026-12-02"},
                   headers=auth_headers)
    assert r.status_code == 200
    days = r.json()["days"]
    assert [d["date"] for d in days] == ["2026-12-01", "2026-12-02"]
    assert days[0]["solar_kwh_m2"] == 6.58
    assert days[1]["solar_kwh_m2"] is None


@pytest.mark.parametrize("params", [
    {"start": "1970-01-01", "end": "1970-01-02"},
    {"start": "2026-12-02", "end": "2026-12-01"},
    {"start": "2024-01-01", "end": "2025-06-01"},
    {"start": "2026-12-01", "end": "2099-01-01"},
])
def test_history_rejects_bad_ranges(client, auth_headers, params):
    assert client.get("/api/climate/history", params={**Q, **params}, headers=auth_headers).status_code == 422


def test_bad_coordinates(client, auth_headers):
    assert client.get("/api/climate/current", params={"lat": 91, "lon": 0}, headers=auth_headers).status_code == 422


def test_layers(client, auth_headers):
    body = client.get("/api/satellite/layers", headers=auth_headers).json()
    layers = {l["id"]: l for l in body["layers"]}
    assert len(layers) == len(gibs.LAYERS)
    tc = layers["true_color"]
    assert tc["latest_date"] == "2026-12-10"
    assert "2026-12-10/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg" in tc["tile_url"]
    assert tc["max_zoom"] == 8
    assert layers["fires"]["tile_url"] is None


def test_latest_date_is_capped_at_yesterday_on_every_call(client, auth_headers, monkeypatch):
    from datetime import date
    monkeypatch.setattr(gibs, "_yesterday", lambda: date(2026, 12, 5))
    for _ in range(2):  # second call is served from cache
        layers = client.get("/api/satellite/layers", headers=auth_headers).json()["layers"]
        assert layers[0]["latest_date"] == "2026-12-05"


def test_image(client, auth_headers):
    r = client.get("/api/satellite/image", params={**Q, "date": "2026-12-10"}, headers=auth_headers)
    assert r.status_code == 200
    assert r.headers["content-type"] == "image/jpeg"
    assert r.headers["x-imagery-date"] == "2026-12-10"
    assert r.content == JPEG


def test_image_unknown_layer(client, auth_headers):
    r = client.get("/api/satellite/image", params={**Q, "layer": "nope"}, headers=auth_headers)
    assert r.status_code == 422


def test_upstream_failure_returns_502(client, auth_headers):
    http.set_client(httpx.AsyncClient(transport=httpx.MockTransport(lambda req: httpx.Response(500))))
    r = client.get("/api/climate/current", params=Q, headers=auth_headers)
    assert r.status_code == 502
    assert r.json()["detail"] == "Open-Meteo is unavailable, try again shortly"


def test_upstream_timeout_returns_504(client, auth_headers):
    def boom(req):
        raise httpx.ReadTimeout("slow", request=req)
    http.set_client(httpx.AsyncClient(transport=httpx.MockTransport(boom)))
    r = client.get("/api/climate/current", params=Q, headers=auth_headers)
    assert r.status_code == 504
