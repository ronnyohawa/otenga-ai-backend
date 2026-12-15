from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health():
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"


def test_chat_rejects_empty_messages():
    r = client.post("/api/chat", json={"messages": []})
    assert r.status_code == 422


def test_chat_requires_last_message_from_user():
    r = client.post("/api/chat", json={"messages": [{"role": "assistant", "content": "hi"}]})
    assert r.status_code == 422
