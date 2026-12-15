USER = {"email": "Juma@Example.com", "full_name": "Juma Otieno", "password": "secret123"}


def register(client, **overrides):
    return client.post("/api/auth/register", json={**USER, **overrides})


def test_register_returns_token_and_user(client):
    r = register(client)
    assert r.status_code == 201
    body = r.json()
    assert body["access_token"] and body["token_type"] == "bearer"
    assert body["user"]["email"] == "juma@example.com"  # stored lower-case
    assert "password" not in str(body)


def test_register_duplicate_email(client):
    register(client)
    r = register(client, email="juma@example.com")
    assert r.status_code == 409


def test_register_rejects_weak_password(client):
    assert register(client, password="short1").status_code == 422
    assert register(client, password="onlyletters").status_code == 422


def test_register_rejects_bad_email(client):
    assert register(client, email="not-an-email").status_code == 422


def test_login_success(client):
    register(client)
    r = client.post("/api/auth/login", json={"email": "juma@example.com", "password": "secret123"})
    assert r.status_code == 200
    assert r.json()["user"]["full_name"] == "Juma Otieno"


def test_login_wrong_password(client):
    register(client)
    r = client.post("/api/auth/login", json={"email": "juma@example.com", "password": "wrong1234"})
    assert r.status_code == 401


def test_login_unknown_email(client):
    r = client.post("/api/auth/login", json={"email": "nobody@example.com", "password": "secret123"})
    assert r.status_code == 401


def test_me_with_token(client):
    token = register(client).json()["access_token"]
    r = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 200
    assert r.json()["email"] == "juma@example.com"


def test_me_without_or_bad_token(client):
    assert client.get("/api/auth/me").status_code == 401
    bad = {"Authorization": "Bearer not.a.token"}
    assert client.get("/api/auth/me", headers=bad).status_code == 401


def test_created_at_is_utc_everywhere(client):
    token = register(client).json()["access_token"]
    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"}).json()
    assert me["created_at"].endswith("Z")
