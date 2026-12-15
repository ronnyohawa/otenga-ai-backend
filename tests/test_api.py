def test_health(client):
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"


def test_chat_requires_login(client):
    r = client.post("/api/chat", json={"messages": [{"role": "user", "content": "hi"}]})
    assert r.status_code == 401


def test_chat_rejects_empty_messages(client, auth_headers):
    r = client.post("/api/chat", json={"messages": []}, headers=auth_headers)
    assert r.status_code == 422


def test_chat_requires_last_message_from_user(client, auth_headers):
    r = client.post(
        "/api/chat",
        json={"messages": [{"role": "assistant", "content": "hi"}]},
        headers=auth_headers,
    )
    assert r.status_code == 422


def test_chat_without_ai_key_returns_503(client, auth_headers, monkeypatch):
    monkeypatch.setattr("app.routes.chat.is_configured", lambda: False)
    r = client.post("/api/chat", json={"messages": [{"role": "user", "content": "hi"}]}, headers=auth_headers)
    assert r.status_code == 503
    r = client.post("/api/chat/stream", json={"messages": [{"role": "user", "content": "hi"}]}, headers=auth_headers)
    assert r.status_code == 503
