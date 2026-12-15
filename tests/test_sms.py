import json
from urllib.parse import parse_qs

import httpx
import pytest

from app import http
from app.ai import context, runner
from app.ai.report import FarmReport
from app.config import get_settings
from app.services import sms

REPORT = {
    "headline": "Soil is drying; top-dress before Friday's rain.",
    "overall_status": "watch",
    "summary": "s", "answer": None, "sections": [], "risks": [], "data_gaps": [],
    "actions": [{"priority": "high", "action": "Top-dress with CAN", "when": "Thursday", "why": "w"}],
    "sms_text": "Top-dress maize with CAN on 17–18 Dec before the rain. Only 26 mm rain in 30 days.",
}
SENT = []


def at_ok(request: httpx.Request) -> httpx.Response:
    SENT.append({"url": str(request.url), "headers": dict(request.headers),
                 "form": {k: v[0] for k, v in parse_qs(request.content.decode()).items()}})
    to = SENT[-1]["form"]["to"]
    return httpx.Response(200, json={"SMSMessageData": {"Message": "Sent to 1/1 Total Cost: KES 0.8000", "Recipients": [
        {"statusCode": 101, "number": to, "status": "Success", "cost": "KES 0.8000", "messageId": "ATPid_123"}]}})


@pytest.fixture(autouse=True)
def at_settings(monkeypatch):
    s = get_settings()
    monkeypatch.setattr(s, "at_username", "sandbox")
    monkeypatch.setattr(s, "at_api_key", "test-key")
    monkeypatch.setattr(s, "at_sender_id", None)
    monkeypatch.setattr(s, "sms_callback_token", "cb-secret")
    monkeypatch.setattr(s, "sms_send_analysis", True)
    SENT.clear()
    http.set_client(httpx.AsyncClient(transport=httpx.MockTransport(at_ok)))
    yield
    http.set_client(None)


@pytest.fixture()
def no_gather(monkeypatch):
    async def gather(db, farm):
        return {"farm": {"name": farm.name}}, [], []

    async def model(system, prompt, images):
        return FarmReport.model_validate(REPORT), "claude", "claude-opus-5-5"
    monkeypatch.setattr(context, "gather", gather)
    monkeypatch.setattr(runner, "run_model", model)


@pytest.mark.parametrize("raw,expected", [
    ("0712 345 678", "+254712345678"), ("254712345678", "+254712345678"),
    ("+254-712-345-678", "+254712345678"), ("00254712345678", "+254712345678"),
])
def test_normalize_phone(raw, expected):
    assert sms.normalize_phone(raw) == expected


@pytest.mark.parametrize("raw", ["", "12345", "0712", "+abc", "+1234567890123456"])
def test_normalize_phone_rejects(raw):
    with pytest.raises(ValueError):
        sms.normalize_phone(raw)


def test_to_gsm_and_segments():
    t = sms.to_gsm("Rain 18–19 Dec – “good” \U0001F327. Temp 28°C")
    assert t == 'Rain 18-19 Dec - "good". Temp 28 deg C'
    assert sms.segments("a" * 160) == 1 and sms.segments("a" * 161) == 2 and sms.segments("a" * 459) == 3


def test_send_request_shape():
    import asyncio
    r = asyncio.run(sms.send("+254712345678", "hello"))
    assert r.ok and r.message_id == "ATPid_123" and r.cost == "KES 0.8000"
    req = SENT[0]
    assert req["url"] == "https://api.sandbox.africastalking.com/version1/messaging"
    assert req["headers"]["apikey"] == "test-key" and req["headers"]["accept"] == "application/json"
    assert req["form"] == {"username": "sandbox", "to": "+254712345678", "message": "hello", "bulkSMSMode": "1"}


def test_send_production_url_and_sender_id(monkeypatch):
    import asyncio
    monkeypatch.setattr(get_settings(), "at_username", "otenga")
    monkeypatch.setattr(get_settings(), "at_sender_id", "OTENGA")
    asyncio.run(sms.send("+254712345678", "hi"))
    assert SENT[0]["url"] == "https://api.africastalking.com/version1/messaging"
    assert SENT[0]["form"]["from"] == "OTENGA"


@pytest.mark.parametrize("response,error", [
    (httpx.Response(200, json={"SMSMessageData": {"Message": "x", "Recipients": [
        {"statusCode": 403, "number": "+2547", "status": "InvalidPhoneNumber", "cost": "0", "messageId": "None"}]}}),
     "InvalidPhoneNumber (code 403)"),
    (httpx.Response(200, json={"SMSMessageData": {"Message": "InvalidSenderId", "Recipients": []}}), "InvalidSenderId"),
    (httpx.Response(401, text="The supplied authentication is invalid"), "The supplied authentication is invalid"),
    (httpx.Response(200, text="<html>oops</html>"), "Unexpected response"),
])
def test_send_failures(response, error):
    import asyncio
    http.set_client(httpx.AsyncClient(transport=httpx.MockTransport(lambda req: response)))
    r = asyncio.run(sms.send("+254712345678", "hi"))
    assert not r.ok and error in r.error


def test_register_and_update_phone(client, auth_headers):
    r = client.post("/api/auth/register", json={"email": "f@example.com", "full_name": "F",
                                                "password": "secret123", "phone_number": "0711 222 333"})
    assert r.json()["user"]["phone_number"] == "+254711222333"
    assert client.post("/api/auth/register", json={"email": "g@example.com", "full_name": "G", "password": "secret123",
                                                   "phone_number": "123"}).status_code == 422
    me = client.patch("/api/auth/me", headers=auth_headers, json={"phone_number": "+254700000001", "sms_enabled": False})
    assert me.status_code == 200 and me.json()["phone_number"] == "+254700000001" and me.json()["sms_enabled"] is False
    me = client.patch("/api/auth/me", headers=auth_headers, json={"phone_number": ""})
    assert me.json()["phone_number"] is None
    assert client.patch("/api/auth/me", headers=auth_headers, json={"phone_number": "nope"}).status_code == 422


def _run_analysis(client, headers, farm):
    url = f"/api/farms/{farm['id']}/analyses"
    aid = client.post(url, headers=headers, json={}).json()["id"]
    return url, aid, client.get(f"{url}/{aid}", headers=headers).json()


def test_analysis_texts_farmer_automatically(client, auth_headers, farm, no_gather):
    client.patch("/api/auth/me", headers=auth_headers, json={"phone_number": "0712345678"})
    url, aid, a = _run_analysis(client, auth_headers, farm)
    assert a["status"] == "completed"
    assert a["sms"]["status"] == "sent" and a["sms"]["to"] == "+254712345678"
    body = SENT[0]["form"]["message"]
    assert body.startswith("Otenga AI - Test Shamba:\nTop-dress maize with CAN on 17-18 Dec")
    assert body.endswith("Full report in the Otenga app.") and body.isascii()
    log = client.get("/api/sms/messages", headers=auth_headers).json()
    assert log[0]["analysis_id"] == aid and log[0]["segments"] == 1 and log[0]["cost"] == "KES 0.8000"


def test_no_sms_without_phone_or_when_disabled(client, auth_headers, farm, no_gather):
    _, _, a = _run_analysis(client, auth_headers, farm)
    assert a["status"] == "completed" and a["sms"] is None
    client.patch("/api/auth/me", headers=auth_headers, json={"phone_number": "0712345678", "sms_enabled": False})
    _, _, a = _run_analysis(client, auth_headers, farm)
    assert a["sms"] is None and SENT == []


def test_failed_sms_does_not_fail_analysis(client, auth_headers, farm, no_gather):
    client.patch("/api/auth/me", headers=auth_headers, json={"phone_number": "0712345678"})
    http.set_client(httpx.AsyncClient(transport=httpx.MockTransport(lambda r: httpx.Response(401, text="bad key"))))
    _, _, a = _run_analysis(client, auth_headers, farm)
    assert a["status"] == "completed" and a["sms"]["status"] == "failed" and "bad key" in a["sms"]["error"]


def test_send_analysis_sms_on_demand(client, auth_headers, farm, no_gather, monkeypatch):
    monkeypatch.setattr(get_settings(), "sms_send_analysis", False)
    url, aid, _ = _run_analysis(client, auth_headers, farm)
    r = client.post(f"{url}/{aid}/sms", headers=auth_headers, json={})
    assert r.status_code == 422 and "No phone number" in r.json()["detail"]
    r = client.post(f"{url}/{aid}/sms", headers=auth_headers, json={"phone_number": "0799 000 111"})
    assert r.status_code == 200 and r.json()["to"] == "+254799000111" and r.json()["status"] == "sent"
    assert client.post(f"{url}/{aid}/sms", headers=auth_headers, json={"phone_number": "12"}).status_code == 422
    http.set_client(httpx.AsyncClient(transport=httpx.MockTransport(lambda r: httpx.Response(401, text="bad key"))))
    r = client.post(f"{url}/{aid}/sms", headers=auth_headers, json={"phone_number": "0799000111"})
    assert r.status_code == 502 and r.json()["detail"]["sms"]["status"] == "failed"


def test_send_sms_requires_configuration(client, auth_headers, farm, no_gather, monkeypatch):
    monkeypatch.setattr(get_settings(), "sms_send_analysis", False)
    url, aid, _ = _run_analysis(client, auth_headers, farm)
    monkeypatch.setattr(get_settings(), "at_api_key", None)
    assert client.post(f"{url}/{aid}/sms", headers=auth_headers, json={"phone_number": "0712345678"}).status_code == 503
    assert client.get("/api/sms/status", headers=auth_headers).json()["ready"] is False


def test_delivery_reports(client, auth_headers, farm, no_gather):
    client.patch("/api/auth/me", headers=auth_headers, json={"phone_number": "0712345678"})
    _run_analysis(client, auth_headers, farm)
    report = {"id": "ATPid_123", "status": "Failed", "phoneNumber": "+254712345678",
              "networkCode": "63902", "failureReason": "AbsentSubscriber", "retryCount": "0"}
    assert client.post("/api/sms/delivery-reports?token=wrong", data=report).status_code == 403
    assert client.post("/api/sms/delivery-reports", data=report).status_code == 403
    assert client.post("/api/sms/delivery-reports?token=cb-secret", data=report).json() == {"result": "ok"}
    msg = client.get("/api/sms/messages", headers=auth_headers).json()[0]
    assert msg["status"] == "failed" and msg["error"] == "AbsentSubscriber" and msg["provider_status"] == "Failed"
    r = client.post("/api/sms/delivery-reports?token=cb-secret", json={**report, "status": "Success"})
    assert r.json() == {"result": "ok"}
    assert client.get("/api/sms/messages", headers=auth_headers).json()[0]["status"] == "delivered"
    unknown = client.post("/api/sms/delivery-reports?token=cb-secret", data={"id": "nope", "status": "Success"})
    assert unknown.status_code == 200 and unknown.json() == {"result": "ignored"}


def test_sms_history_is_private(client, auth_headers, other_headers, farm, no_gather):
    client.patch("/api/auth/me", headers=auth_headers, json={"phone_number": "0712345678"})
    _run_analysis(client, auth_headers, farm)
    assert client.get("/api/sms/messages", headers=other_headers).json() == []
