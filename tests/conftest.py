import os
import tempfile

# Use a throwaway database for tests; must be set before the app is imported.
_db_dir = tempfile.mkdtemp()
os.environ["DATABASE_URL"] = f"sqlite:///{_db_dir}/test.db"
os.environ["ENVIRONMENT"] = "test"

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
