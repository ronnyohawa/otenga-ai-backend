import io

from PIL import Image


def jpeg_bytes() -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (64, 48), (60, 140, 40)).save(buf, "JPEG")
    return buf.getvalue()


def test_farm_crud(client, auth_headers, farm):
    fid = farm["id"]
    assert client.get("/api/farms", headers=auth_headers).json()[0]["id"] == fid
    r = client.patch(f"/api/farms/{fid}", headers=auth_headers, json={"irrigation": "drip", "notes": "hilly"})
    assert r.status_code == 200 and r.json()["irrigation"] == "drip"
    assert client.patch(f"/api/farms/{fid}", headers=auth_headers, json={"name": None}).status_code == 422
    assert client.delete(f"/api/farms/{fid}", headers=auth_headers).status_code == 204
    assert client.get(f"/api/farms/{fid}", headers=auth_headers).status_code == 404


def test_farm_validation(client, auth_headers):
    base = {"name": "X", "latitude": 1, "longitude": 35}
    assert client.post("/api/farms", headers=auth_headers, json={**base, "latitude": 95}).status_code == 422
    bad_poly = {"type": "Polygon", "coordinates": [[[35, 1], [35.1, 1], [35.1, 1.1]]]}
    assert client.post("/api/farms", headers=auth_headers, json={**base, "boundary": bad_poly}).status_code == 422
    assert client.post("/api/farms", headers=auth_headers, json={**base, "irrigation": "magic"}).status_code == 422


def test_farms_are_private(client, farm, other_headers):
    fid = farm["id"]
    assert client.get("/api/farms", headers=other_headers).json() == []
    assert client.get(f"/api/farms/{fid}", headers=other_headers).status_code == 404
    assert client.post(f"/api/farms/{fid}/crops", headers=other_headers, json={"crop": "maize"}).status_code == 404
    assert client.get(f"/api/farms/{fid}/readings", headers=other_headers).status_code == 404


def test_crops(client, auth_headers, farm):
    url = f"/api/farms/{farm['id']}/crops"
    r = client.post(url, headers=auth_headers, json={"crop": "maize", "planted_on": "2026-10-20",
                                                     "expected_harvest_on": "2027-03-15"})
    assert r.status_code == 201
    cid = r.json()["id"]
    assert client.patch(f"{url}/{cid}", headers=auth_headers, json={"status": "harvested", "yield_kg": 5400}).json()["yield_kg"] == 5400
    assert client.post(url, headers=auth_headers, json={"crop": "beans", "planted_on": "2026-10-20",
                                                        "expected_harvest_on": "2026-09-01"}).status_code == 422
    assert client.delete(f"{url}/{cid}", headers=auth_headers).status_code == 204
    assert client.get(url, headers=auth_headers).json() == []


def test_soil_tests(client, auth_headers, farm):
    url = f"/api/farms/{farm['id']}/soil-tests"
    assert client.post(url, headers=auth_headers, json={"sampled_on": "2026-09-30", "ph": 5.4}).status_code == 201
    assert client.post(url, headers=auth_headers, json={"sampled_on": "2026-09-30", "ph": 15}).status_code == 422
    assert client.get(url, headers=auth_headers).json()[0]["ph"] == 5.4


def test_readings_manual_and_summary(client, auth_headers, farm):
    url = f"/api/farms/{farm['id']}/readings"
    r = client.post(url, headers=auth_headers, json={"readings": [
        {"metric": "Soil_Moisture", "value": 20, "recorded_at": "2026-12-10T07:00:00Z"},
        {"metric": "soil_moisture", "value": 18, "recorded_at": "2026-12-12T10:00:00+03:00"},
    ]})
    assert r.json() == {"created": 2}
    rows = client.get(url, headers=auth_headers, params={"metric": "soil_moisture"}).json()
    assert [x["value"] for x in rows] == [18, 20]  # newest first
    assert rows[0]["recorded_at"] == "2026-12-12T07:00:00Z" and rows[0]["unit"] == "%"
    summary = client.get(f"{url}/summary", headers=auth_headers).json()["metrics"][0]
    assert summary["latest_value"] == 18 and summary["avg"] == 19


def test_readings_rejected(client, auth_headers, farm):
    url = f"/api/farms/{farm['id']}/readings"
    assert client.post(url, headers=auth_headers, json={"readings": [{"metric": "bad metric!", "value": 1}]}).status_code == 422
    assert client.post(url, headers=auth_headers, json={"readings": [
        {"metric": "rainfall", "value": 1, "recorded_at": "2099-01-01T00:00:00Z"}]}).status_code == 422
    assert client.post(url, headers=auth_headers, json={"readings": []}).status_code == 422


def test_readings_csv(client, auth_headers, farm):
    url = f"/api/farms/{farm['id']}/readings/csv"
    good = b"metric,value,recorded_at,unit\nsoil_moisture,22,2026-12-10T07:00:00Z,%\nrainfall,4.5,2026-12-11,\n"
    r = client.post(url, headers=auth_headers, files={"file": ("r.csv", good, "text/csv")})
    assert r.status_code == 201 and r.json() == {"created": 2}
    bad = b"metric,value\nsoil_moisture,not-a-number\n"
    r = client.post(url, headers=auth_headers, files={"file": ("r.csv", bad, "text/csv")})
    assert r.status_code == 422 and "Row 2" in r.json()["detail"]
    r = client.post(url, headers=auth_headers, files={"file": ("r.csv", b"a,b\n1,2\n", "text/csv")})
    assert r.status_code == 422


def test_files(client, auth_headers, farm):
    url = f"/api/farms/{farm['id']}/files"
    r = client.post(url, headers=auth_headers, files={"file": ("leaf.jpg", jpeg_bytes(), "image/jpeg")},
                    data={"caption": "yellow leaves", "taken_on": "2026-12-14"})
    assert r.status_code == 201, r.text
    f = r.json()
    assert f["kind"] == "photo" and f["caption"] == "yellow leaves"
    content = client.get(f"{url}/{f['id']}/content", headers=auth_headers)
    assert content.status_code == 200 and content.content == jpeg_bytes()
    assert client.get(url, headers=auth_headers, params={"kind": "document"}).json() == []
    assert client.delete(f"{url}/{f['id']}", headers=auth_headers).status_code == 204
    assert client.get(f"{url}/{f['id']}/content", headers=auth_headers).status_code == 404


def test_files_rejected(client, auth_headers, farm):
    url = f"/api/farms/{farm['id']}/files"
    assert client.post(url, headers=auth_headers, files={"file": ("x.png", b"not an image", "image/png")}).status_code == 422
    assert client.post(url, headers=auth_headers, files={"file": ("x.exe", b"MZ...", "application/x-msdownload")}).status_code == 415


def test_sensor_device_ingest(client, auth_headers, farm):
    r = client.post(f"/api/farms/{farm['id']}/devices", headers=auth_headers, json={"name": "Probe 1"})
    assert r.status_code == 201
    key, dev_id = r.json()["api_key"], r.json()["id"]
    assert key.startswith("otk_")
    assert "api_key" not in client.get(f"/api/farms/{farm['id']}/devices", headers=auth_headers).json()[0]

    r = client.post("/api/ingest/readings", headers={"X-Device-Key": key},
                    json={"readings": [{"metric": "soil_moisture", "value": 17.5}]})
    assert r.status_code == 201
    row = client.get(f"/api/farms/{farm['id']}/readings", headers=auth_headers).json()[0]
    assert row["source"] == "sensor" and row["device_id"] == dev_id
    assert client.get(f"/api/farms/{farm['id']}/devices", headers=auth_headers).json()[0]["last_seen_at"]

    bad = {"readings": [{"metric": "soil_moisture", "value": 1}]}
    assert client.post("/api/ingest/readings", json=bad).status_code == 401
    assert client.post("/api/ingest/readings", headers={"X-Device-Key": key[:12] + "x" * 30}, json=bad).status_code == 401
    client.delete(f"/api/farms/{farm['id']}/devices/{dev_id}", headers=auth_headers)
    assert client.post("/api/ingest/readings", headers={"X-Device-Key": key}, json=bad).status_code == 401


def test_deleting_farm_removes_everything(client, auth_headers, farm):
    from sqlalchemy import func, select

    from app.database import SessionLocal
    from app.models import FarmAlert, OutbreakReport

    fid = farm["id"]
    client.post(f"/api/farms/{fid}/outbreaks", headers=auth_headers, json={"crop": "maize", "problem": "Fall armyworm"})
    with SessionLocal() as db:
        db.add(FarmAlert(farm_id=fid, user_id=db.scalars(select(OutbreakReport.user_id)).first(), kind="heat",
                         key="heat:x", severity="medium", title="t", message="m"))
        db.commit()
    assert client.delete(f"/api/farms/{fid}", headers=auth_headers).status_code == 204
    with SessionLocal() as db:
        assert db.scalar(select(func.count()).select_from(OutbreakReport)) == 0
        assert db.scalar(select(func.count()).select_from(FarmAlert)) == 0
    near = client.get("/api/outbreaks/nearby", headers=auth_headers, params={"lat": 1.02, "lon": 35.0}).json()
    assert near["reports"] == []
