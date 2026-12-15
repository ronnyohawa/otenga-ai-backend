import os
import tempfile

# Use a throwaway database for tests; must be set before the app is imported.
_db_dir = tempfile.mkdtemp()
# Set TEST_DATABASE_URL to run the suite against Postgres instead of SQLite.
os.environ["DATABASE_URL"] = os.environ.get("TEST_DATABASE_URL") or f"sqlite:///{_db_dir}/test.db"
os.environ["ENVIRONMENT"] = "test"
os.environ["STORAGE_DIR"] = f"{_db_dir}/storage"

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.database import Base, engine  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture()
def client():
    with TestClient(app) as c:  # runs startup (creates tables)
        yield c
    Base.metadata.drop_all(bind=engine)


@pytest.fixture()
def auth_headers(client):
    r = client.post(
        "/api/auth/register",
        json={"email": "amina@example.com", "full_name": "Amina", "password": "secret123"},
    )
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.fixture()
def other_headers(client):
    r = client.post(
        "/api/auth/register",
        json={"email": "other@example.com", "full_name": "Other", "password": "secret123"},
    )
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.fixture()
def farm(client, auth_headers):
    r = client.post("/api/farms", headers=auth_headers, json={
        "name": "Test Shamba", "latitude": 1.02, "longitude": 35.0, "area_ha": 2.5,
        "boundary": {"type": "Polygon", "coordinates": [[[34.998, 1.018], [35.002, 1.018], [35.002, 1.022],
                                                         [34.998, 1.022], [34.998, 1.018]]]},
    })
    assert r.status_code == 201, r.text
    return r.json()
