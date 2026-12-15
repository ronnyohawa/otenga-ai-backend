import asyncio
from datetime import datetime, timedelta
from urllib.parse import parse_qs

import httpx
import pytest

from app import http
from app.config import get_settings
from app.services import alerts, disease, scheduler, weather

SENT = []
START = datetime(2026, 12, 15)


def weather_handler(daily_rain=(0, 45, 2, 0, 0, 0, 0), tmax=(28,) * 7, tmin=(12,) * 7, humid=False):
    def handler(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        if "africastalking" in url:
            form = {k: v[0] for k, v in parse_qs(request.content.decode()).items()}
            SENT.append(form)
            return httpx.Response(200, json={"SMSMessageData": {"Message": "ok", "Recipients": [
                {"statusCode": 101, "number": form["to"], "status": "Success", "cost": "KES 0.8000", "messageId": "ATPid_a"}]}})
        if "daily=" in url:
            dates = [(START + timedelta(days=i)).strftime("%Y-%m-%d") for i in range(7)]
            return httpx.Response(200, json={"latitude": 1, "longitude": 35, "elevation": 1900, "timezone": "Africa/Nairobi",
                "daily": {"time": dates, "weather_code": [61] * 7, "temperature_2m_max": list(tmax),
                          "temperature_2m_min": list(tmin), "precipitation_sum": list(daily_rain),
                          "precipitation_probability_max": [80] * 7, "wind_speed_10m_max": [10] * 7,
                          "uv_index_max": [8] * 7, "sunrise": dates, "sunset": dates}})
        if "hourly=" in url:
            times, t, h, p = [], [], [], []
            for i in range(7 * 24):
                ts = START + timedelta(hours=i)
                times.append(ts.strftime("%Y-%m-%dT%H:%M"))
                t.append(22 if ts.hour >= 6 else 12)
                h.append(95 if humid else 50)
                p.append(0)
            return httpx.Response(200, json={"hourly": {"time": times, "temperature_2m": t,
                                                        "relative_humidity_2m": h, "precipitation": p}})
        return httpx.Response(404)
    return handler


@pytest.fixture(autouse=True)
def setup(monkeypatch):
    s = get_settings()
    for k, v in {"at_username": "sandbox", "at_api_key": "k", "alerts_run_token": "run-secret"}.items():
        monkeypatch.setattr(s, k, v)
    SENT.clear()
    for c in (weather._forecast_cache, disease._cache):
        c.clear()
    http.set_client(httpx.AsyncClient(transport=httpx.MockTransport(weather_handler())))
    yield
    http.set_client(None)


def use(handler):
    for c in (weather._forecast_cache, disease._cache):
        c.clear()
    http.set_client(httpx.AsyncClient(transport=httpx.MockTransport(handler)))


@pytest.fixture()
def farmer(client, auth_headers, farm):
    client.patch("/api/auth/me", headers=auth_headers, json={"phone_number": "0712345678"})
    client.post(f"/api/farms/{farm['id']}/crops", headers=auth_headers, json={"crop": "maize", "status": "growing"})
    return farm


def test_preview_heavy_rain(client, auth_headers, farmer):
    r = client.get(f"/api/farms/{farmer['id']}/alerts/preview", headers=auth_headers)
    assert r.status_code == 200
    body = r.json()
    kinds = [a["kind"] for a in body["alerts"]]
    assert kinds == ["heavy_rain"]
    assert body["alerts"][0]["title"] == "Heavy rain 16 Dec" and body["alerts"][0]["severity"] == "medium"
    assert body["would_text"] and "Heavy rain up to 45 mm 16 Dec" in body["sms_preview"]
    assert SENT == [] and client.get("/api/alerts", headers=auth_headers).json() == []  # preview saves/sends nothing


def test_all_alert_kinds():
    use(weather_handler(daily_rain=(0,) * 7, tmax=(36, 39, 30, 30, 30, 30, 30), tmin=(1, 5, 5, 5, 5, 5, 5), humid=True))

    class FakeFarm:
        id, latitude, longitude, irrigation, name = "f", 1.0, 35.0, "none", "F"

    class FakeDB:
        def scalars(self, q):
            class R:
                def all(self_inner):
                    class C:
                        crop, status = "potato", "growing"
                    return [C()]
            return R()
    found = asyncio.run(alerts.candidates(FakeDB(), FakeFarm()))
    kinds = {c.kind: c for c in found}
    assert set(kinds) == {"heat", "frost", "dry_spell", "disease"}
    assert kinds["heat"].severity == "high" and kinds["heat"].title == "Very hot 15-16 Dec"
    assert kinds["disease"].key == "disease:late_blight"
    assert [c.severity for c in found][:3] == ["high", "high", "high"]  # high first


def test_check_farm_texts_once_and_does_not_repeat(client, auth_headers, farmer):
    from app.database import SessionLocal
    from app.models import Farm

    with SessionLocal() as db:
        f = db.get(Farm, farmer["id"])
        first = asyncio.run(alerts.check_farm(db, f))
        second = asyncio.run(alerts.check_farm(db, f))
    assert first["new"] == 1 and first["sms"]["status"] == "sent"
    assert second["new"] == 0 and second["sms"] is None
    assert len(SENT) == 1 and SENT[0]["to"] == "+254712345678"
    assert SENT[0]["message"].startswith("Otenga AI alert - Test Shamba:\n1) Heavy rain")
    feed = client.get("/api/alerts", headers=auth_headers).json()
    assert len(feed) == 1 and feed[0]["kind"] == "heavy_rain" and feed[0]["sms_status"] == "sent"
    assert client.get("/api/sms/messages", headers=auth_headers).json()[0]["segments"] == 1


def test_alerts_saved_but_not_texted_when_switched_off(client, auth_headers, farmer):
    me = client.patch("/api/auth/me", headers=auth_headers, json={"sms_alerts_enabled": False}).json()
    assert me["sms_alerts_enabled"] is False
    r = client.post("/api/alerts/run", headers={"X-Alerts-Token": "run-secret"})
    assert r.json()["alerts_created"] == 1 and r.json()["sms_sent"] == 0 and SENT == []
    assert client.get("/api/alerts", headers=auth_headers).json()[0]["sms_status"] is None


def test_daily_run_once_per_day_and_token(client, auth_headers, farmer):
    assert client.post("/api/alerts/run").status_code == 403
    assert client.post("/api/alerts/run", headers={"X-Alerts-Token": "wrong"}).status_code == 403
    first = client.post("/api/alerts/run", headers={"X-Alerts-Token": "run-secret"}).json()
    assert first["skipped"] is False and first["farms_checked"] == 1 and first["sms_sent"] == 1
    again = client.post("/api/alerts/run", headers={"X-Alerts-Token": "run-secret"}).json()
    assert again["skipped"] is True
    forced = client.post("/api/alerts/run?force=true", headers={"X-Alerts-Token": "run-secret"}).json()
    assert forced["skipped"] is False and forced["alerts_created"] == 0  # same event isn't alerted twice
    assert len(SENT) == 1


def test_sms_cap(client, auth_headers, farmer, monkeypatch):
    monkeypatch.setattr(get_settings(), "alerts_max_sms_per_run", 0)
    r = client.post("/api/alerts/run", headers={"X-Alerts-Token": "run-secret"}).json()
    assert r["alerts_created"] == 1 and r["sms_sent"] == 0 and SENT == []


def test_alert_feed_is_private(client, auth_headers, other_headers, farmer):
    client.post("/api/alerts/run", headers={"X-Alerts-Token": "run-secret"})
    assert client.get("/api/alerts", headers=other_headers).json() == []
    assert client.get(f"/api/farms/{farmer['id']}/alerts/preview", headers=other_headers).status_code == 404


def test_compose_drops_least_urgent_to_fit():
    class F:
        name = "Farm"
    items = [alerts.Candidate("k", f"k{i}", "high", "t", "m", "x" * 150) for i in range(5)]
    text = alerts.compose_sms(F(), items)
    assert len(text) <= 459 and "1) " in text and "5) " not in text


def test_scheduler_next_run():
    from zoneinfo import ZoneInfo
    tz = ZoneInfo("Africa/Nairobi")
    assert scheduler.seconds_until_next_run(datetime(2026, 12, 15, 6, 0, tzinfo=tz), 7) == 3600
    assert scheduler.seconds_until_next_run(datetime(2026, 12, 15, 8, 0, tzinfo=tz), 7) == 23 * 3600


def test_first_step_keeps_whole_sentence():
    late_blight = next(r for r in disease.RULES if r.id == "late_blight").advice
    assert alerts.first_step(late_blight) == "Spray a protective fungicide before the wet spell"
    assert alerts.first_step("Check leaves; spray if found.") == "Check leaves"
