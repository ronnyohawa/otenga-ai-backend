import asyncio
from datetime import date, datetime, timedelta, timezone

import httpx
import pytest

from app import http
from app.config import get_settings
from app.services import crop_advice, crops, disease, outbreaks, outlook, soil


def hourly(days: int, temp: float, rh: float, rain: float, tmin: float | None = None):
    """7 days of hourly weather; tmin applies to night hours (0-5)."""
    start = datetime(2026, 12, 15)
    times, t, h, p = [], [], [], []
    for i in range(days * 24):
        ts = start + timedelta(hours=i)
        times.append(ts.strftime("%Y-%m-%dT%H:%M"))
        t.append(tmin if (tmin is not None and ts.hour < 6) else temp)
        h.append(rh)
        p.append(rain / 24)
    return {"hourly": {"time": times, "temperature_2m": t, "relative_humidity_2m": h, "precipitation": p}}


def use(handler):
    http.set_client(httpx.AsyncClient(transport=httpx.MockTransport(handler)))


@pytest.fixture(autouse=True)
def clear():
    for c in (disease._cache, outlook._seasonal_cache, outlook._clim_cache, outlook._trend_cache,
              outlook._projection_cache, soil._cache):
        c.clear()
    yield
    http.set_client(None)


# ---------- disease ----------

def test_late_blight_hutton_criteria():
    use(lambda r: httpx.Response(200, json=hourly(7, temp=16, rh=95, rain=3, tmin=11)))
    res = asyncio.run(disease.risks(1, 35, ["Irish potato", "maize"]))
    lb = next(r for r in res["risks"] if r["id"] == "late_blight")
    assert lb["risk"] == "high" and len(lb["favourable_days"]) == 7 and lb["crops"] == ["potato"]


def test_dry_weather_low_disease_but_armyworm():
    use(lambda r: httpx.Response(200, json=hourly(7, temp=27, rh=40, rain=0)))
    res = asyncio.run(disease.risks(1, 35, ["maize", "sweet potato"]))
    by = {r["id"]: r["risk"] for r in res["risks"]}
    assert by["fall_armyworm"] == "high" and by["grey_leaf_spot"] == "low"
    assert res["crops_without_rules"] == ["sweet potato"]


def test_late_blight_needs_two_days_in_a_row():
    rule = next(r for r in disease.RULES if r.id == "late_blight")
    wet = disease.Day("d", 11, 20, 15, 8, 2)
    dry = disease.Day("d", 5, 20, 12, 0, 0)
    assert disease.evaluate(rule, [wet, dry, wet, dry])["risk"] == "medium"
    assert disease.evaluate(rule, [dry, wet, wet, dry])["risk"] == "high"


def test_nearby_report_raises_risk():
    use(lambda r: httpx.Response(200, json=hourly(7, temp=15, rh=50, rain=0)))
    report = {"problem": "Fall armyworm", "problem_id": "fall_armyworm"}
    res = asyncio.run(disease.risks(1, 35, ["maize"], [report]))
    faw = next(r for r in res["risks"] if r["id"] == "fall_armyworm")
    assert faw["risk"] == "medium" and faw["nearby_reports"] == 1


def test_find_rule():
    assert disease.find_rule("fall armyworm").id == "fall_armyworm"
    assert disease.find_rule("Late Blight on tomatoes").id == "late_blight"
    assert disease.find_rule("aphids") is None


# ---------- crops ----------

def test_band_scoring():
    assert crops.band(20, 10, 18, 30, 40) == 1
    assert crops.band(14, 10, 18, 30, 40) == 0.5
    assert crops.band(45, 10, 18, 30, 40) == 0
    assert crops.band(None, 10, 18, 30, 40) == 1


def test_crop_table_and_classification():
    table = {c["crop"]: c for c in crops.crop_table()}
    assert len(table) == 36
    assert crops.is_perennial(table["coffee (arabica)"]) and crops.is_perennial(table["sugarcane"])
    assert not crops.is_perennial(table["green gram"]) and not crops.is_perennial(table["maize"])
    assert crops.cycle_days(table["maize"]) == 180


def climate(temp: float, rain_month: float) -> crops.SiteClimate:
    return crops.SiteClimate({m: temp for m in range(1, 13)}, {m: rain_month for m in range(1, 13)}, set())


def test_recommend_highland_vs_lowland():
    high = {r["crop"]: r for r in crops.recommend(climate(17, 150), 3, 6.2, "loam", 2000, False, limit=40)}
    low = {r["crop"]: r for r in crops.recommend(climate(28, 80), 3, 6.5, "sandy loam", 300, False, limit=40)}
    assert high["potato"]["score"] > high["mango"]["score"]
    assert low["mango"]["score"] > low["potato"]["score"]
    assert high["mango"]["notes"]  # explains the limit


def test_acid_soil_and_liming():
    res = {r["crop"]: r for r in crops.recommend(climate(18, 120), 3, 5.0, None, 1500, False, limit=40)}
    assert res["wheat"]["factors"]["soil_ph"] == 0 and res["wheat"]["score_if_limed"] > 0
    assert "soil ph" in res["wheat"]["notes"][0]


def test_irrigation_removes_dryness_limit():
    dry, irrigated = (
        {r["crop"]: r for r in crops.recommend(climate(22, 10), 3, 6.5, None, 1000, irr, limit=40)}
        for irr in (False, True))
    assert dry["tomato"]["factors"]["rainfall"] == 0 and irrigated["tomato"]["factors"]["rainfall"] == 100


def test_soil_notes():
    notes = crops.soil_notes({"phosphorus_ppm": 9, "potassium_ppm": 80, "organic_carbon_pct": 0.8,
                              "nitrogen_pct": None}, 5.2)
    assert len(notes) == 4 and "acidic" in notes[0]


# ---------- outlook ----------

CLIMATE_CALLS = []


def outlook_handler(request: httpx.Request) -> httpx.Response:
    url = str(request.url)
    if "seasonal-api" in url:
        return httpx.Response(200, json={"elevation": 1893, "monthly": {
            "time": ["2026-12-01", "2027-01-01"], "precipitation_mean": [40, 90], "precipitation_anomaly": [-20, 30],
            "temperature_2m_mean": [20, 21], "temperature_2m_anomaly": [0.8, 0.1]}})
    if "climatology" in url:
        months = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"]
        return httpx.Response(200, json={"properties": {"parameter": {
            "T2M": {**{m: 18.0 for m in months}, "ANN": 18.0},
            "PRECTOTCORR": {**{m: 3.0 for m in months}, "ANN": 3.0}}}})
    if "temporal/monthly" in url:
        t = {f"{y}13": 17 + (y - 1981) * 0.02 for y in range(1981, 2026)}
        r = {f"{y}13": 3.0 for y in range(1981, 2026)}
        return httpx.Response(200, json={"properties": {"parameter": {"T2M": t, "PRECTOTCORR": r}}})
    if "climate-api" in url:
        CLIMATE_CALLS.append(url)
        y0, y1 = int(request.url.params["start_date"][:4]), int(request.url.params["end_date"][:4])
        times, tm, tx, pr = [], [], [], []
        for y in range(y0, y1 + 1):
            times.append(f"{y}-06-01")
            fut = y >= 2040
            tm.append(19.5 if fut else 18.0)
            tx.append(31 if fut else 28)
            pr.append(1100 if fut else 1000)
        daily = {"time": times}
        for m in outlook.PROJECTION_MODELS:
            daily |= {f"temperature_2m_mean_{m}": tm, f"temperature_2m_max_{m}": tx, f"precipitation_sum_{m}": pr}
        return httpx.Response(200, json={"daily": daily})
    if "isric" in url:
        return httpx.Response(500)
    return httpx.Response(404)


def test_outlook_endpoint(client, auth_headers):
    use(outlook_handler)
    r = client.get("/api/climate/outlook", params={"lat": 1.02, "lon": 35.0}, headers=auth_headers)
    assert r.status_code == 200, r.text
    body = r.json()
    dec, jan = body["seasonal_forecast"]["months"]
    assert dec["rain_normal_mm"] == 60 and dec["rain_anomaly_pct"] == -33 and dec["rain_outlook"] == "drier than normal"
    assert dec["temp_outlook"] == "warmer than normal" and jan["rain_outlook"] == "wetter than normal"
    assert body["climate_trend"]["temp_trend_c_per_decade"] == 0.2
    proj = body["climate_projection"]
    assert proj["temp_change_c"]["average"] == 1.5 and proj["rain_change_pct"]["average"] == 10
    assert proj["models"][0]["hot_days_per_year"]["future"] == 1.0


def test_projection_downloads_only_needed_years_and_caches_on_disk(monkeypatch, tmp_path):
    monkeypatch.setattr(get_settings(), "storage_dir", str(tmp_path))
    CLIMATE_CALLS.clear()
    use(outlook_handler)
    first = asyncio.run(outlook.projection(1.02, 35.0))
    periods = sorted((httpx.URL(u).params["start_date"][:4], httpx.URL(u).params["end_date"][:4]) for u in CLIMATE_CALLS)
    assert periods == [("1995", "2014"), ("2040", "2049")]  # not the 25 unused years in between
    assert first["grid_cell"] == {"latitude": 1.0, "longitude": 35.0, "size_km": 28}
    outlook._projection_cache.clear()  # e.g. a server restart
    asyncio.run(outlook.projection(1.05, 35.1))  # a nearby farm in the same grid cell
    assert len(CLIMATE_CALLS) == 2  # served from the disk cache
    assert (tmp_path / "cache" / "projections" / "1.0_35.0.json").exists()


def test_crop_recommendations_endpoint(client, auth_headers, farm):
    use(outlook_handler)
    client.post(f"/api/farms/{farm['id']}/soil-tests", headers=auth_headers,
                json={"sampled_on": "2026-09-30", "ph": 5.4, "phosphorus_ppm": 9, "texture": "clay loam"})
    r = client.get(f"/api/farms/{farm['id']}/crop-recommendations", headers=auth_headers,
                   params={"planting_month": "2027-03", "limit": 5})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["planting_month"] == "March 2027" and len(body["recommendations"]) == 5
    assert body["inputs"]["soil_ph"] == 5.4 and "soil test" in body["inputs"]["soil_ph_source"]
    assert body["inputs"]["expected_rain_mm_by_month"]["Dec"] < body["inputs"]["expected_rain_mm_by_month"]["Jan"]
    assert any("Phosphorus is low" in n for n in body["soil_advice"])
    # the soil map service is down in this test: reported as a gap, while the soil test's pH is still used
    assert any("Soil map unavailable" in g for g in body["data_gaps"])
    assert client.get(f"/api/farms/{farm['id']}/crop-recommendations", headers=auth_headers,
                      params={"planting_month": "March"}).status_code == 422


def test_disease_risk_endpoint(client, auth_headers, farm):
    use(lambda r: httpx.Response(200, json=hourly(7, temp=16, rh=95, rain=3, tmin=11)))
    url = f"/api/farms/{farm['id']}/disease-risk"
    assert client.get(url, headers=auth_headers).status_code == 422  # no crops yet
    client.post(f"/api/farms/{farm['id']}/crops", headers=auth_headers, json={"crop": "potato"})
    body = client.get(url, headers=auth_headers).json()
    assert body["risks"][0]["id"] == "late_blight" and body["risks"][0]["risk"] == "high"
    body = client.get(url, headers=auth_headers, params={"crops": "wheat"}).json()
    assert body["crops_checked"] == ["wheat"]


def test_crops_endpoint(client, auth_headers):
    body = client.get("/api/crops", headers=auth_headers).json()
    assert len(body["crops"]) == 36 and body["source"]["name"] == "FAO EcoCrop"


# ---------- outbreaks ----------

def make_farm(client, headers, name, lat, lon):
    return client.post("/api/farms", headers=headers, json={"name": name, "latitude": lat, "longitude": lon}).json()


def test_outbreak_reports_and_nearby_privacy(client, auth_headers, other_headers, farm):
    r = client.post(f"/api/farms/{farm['id']}/outbreaks", headers=auth_headers,
                    json={"crop": "maize", "problem": "fall armyworm", "severity": "high", "affected_pct": 30})
    assert r.status_code == 201, r.text
    rep = r.json()
    assert rep["problem"] == "Fall armyworm" and rep["problem_id"] == "fall_armyworm" and rep["category"] == "pest"

    neighbour = make_farm(client, other_headers, "Neighbour", 1.05, 35.02)  # ~4 km away
    near = client.get("/api/outbreaks/nearby", headers=other_headers,
                      params={"lat": neighbour["latitude"], "lon": neighbour["longitude"], "radius_km": 10}).json()
    assert near["summary"][0]["reports"] == 1 and near["summary"][0]["high_severity"] == 1
    item = near["reports"][0]
    assert "farm_id" not in item and "user_id" not in item and item["distance_km"] == 4
    assert item["approx_location"] == {"latitude": 1.0, "longitude": 35.0}
    far = client.get("/api/outbreaks/nearby", headers=other_headers, params={"lat": 2.0, "lon": 36.0}).json()
    assert far["reports"] == []

    assert client.post(f"/api/farms/{farm['id']}/outbreaks", headers=auth_headers,
                       json={"crop": "maize", "problem": "x", "observed_on": "2099-01-01"}).status_code == 422
    assert client.delete(f"/api/farms/{farm['id']}/outbreaks/{rep['id']}", headers=other_headers).status_code == 404
    assert client.delete(f"/api/farms/{farm['id']}/outbreaks/{rep['id']}", headers=auth_headers).status_code == 204


def test_outbreak_sms_alerts(client, auth_headers, other_headers, farm, monkeypatch):
    s = get_settings()
    for k, v in {"at_username": "sandbox", "at_api_key": "k", "outbreak_sms_alerts": True}.items():
        monkeypatch.setattr(s, k, v)
    sent = []

    def at(request):
        sent.append(request.content.decode())
        return httpx.Response(200, json={"SMSMessageData": {"Message": "ok", "Recipients": [
            {"statusCode": 101, "number": "+254700000002", "status": "Success", "cost": "KES 0.8", "messageId": "m"}]}})
    use(at)
    client.patch("/api/auth/me", headers=other_headers, json={"phone_number": "0700000002"})
    neighbour = make_farm(client, other_headers, "Neighbour", 1.05, 35.02)
    client.post(f"/api/farms/{neighbour['id']}/crops", headers=other_headers, json={"crop": "Maize"})
    far = make_farm(client, other_headers, "Far farm", 2.5, 36.5)
    client.post(f"/api/farms/{far['id']}/crops", headers=other_headers, json={"crop": "maize"})

    report = {"crop": "maize", "problem": "Fall armyworm", "severity": "high"}
    client.post(f"/api/farms/{farm['id']}/outbreaks", headers=auth_headers, json=report)
    assert len(sent) == 1 and "Fall+armyworm" in sent[0] and "Neighbour" in sent[0]
    client.post(f"/api/farms/{farm['id']}/outbreaks", headers=auth_headers, json=report)
    assert len(sent) == 1  # no repeat alert within a week
    msgs = client.get("/api/sms/messages", headers=other_headers).json()
    assert msgs[0]["status"] == "sent"


def test_outbreak_alerts_off_by_default(client, auth_headers, farm):
    assert get_settings().outbreak_sms_alerts is False


def test_next_planting_after_harvest(client, auth_headers, farm):
    from app.ai.context import next_planting
    from app.database import SessionLocal

    today = date(2026, 12, 15)
    with SessionLocal() as db:
        assert next_planting(db, farm["id"], today) == today  # no crops
    client.post(f"/api/farms/{farm['id']}/crops", headers=auth_headers,
                json={"crop": "maize", "planted_on": "2026-10-20", "expected_harvest_on": "2027-12-10"})
    with SessionLocal() as db:
        assert next_planting(db, farm["id"], today) == date(2028, 1, 1)


def test_analysis_includes_own_outbreak_reports(client, auth_headers, farm, monkeypatch):
    from app.ai import runner
    from app.ai.report import FarmReport

    seen = {}

    async def model(system, prompt, images):
        seen["prompt"] = prompt
        return FarmReport.model_validate({"headline": "h", "overall_status": "watch", "summary": "s", "sections": [],
                                          "actions": [], "risks": [], "data_gaps": []}), "claude", "m"
    monkeypatch.setattr(runner, "run_model", model)
    use(lambda r: httpx.Response(503))  # every outside data source down: analysis must still run
    client.post(f"/api/farms/{farm['id']}/outbreaks", headers=auth_headers,
                json={"crop": "maize", "problem": "Fall armyworm", "notes": "holes in leaves"})
    a = client.post(f"/api/farms/{farm['id']}/analyses", headers=auth_headers, json={}).json()
    done = client.get(f"/api/farms/{farm['id']}/analyses/{a['id']}", headers=auth_headers).json()
    assert done["status"] == "completed", done["error"]
    assert "problems_reported_on_this_farm_last_60_days" in seen["prompt"] and "holes in leaves" in seen["prompt"]
    assert any("seasonal forecast unavailable" in g for g in done["data_gaps"])
