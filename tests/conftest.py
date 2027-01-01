import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import config  # noqa: E402
import ratelimit  # noqa: E402


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "DATA_DIR", tmp_path)
    monkeypatch.setattr(config, "MAIL_MODE", "dev_outbox")
    ratelimit.reset()
    import app as app_mod
    with TestClient(app_mod.app, headers={"X-QM": "1"}) as c:
        yield c


def register(c, email="a@example.com", **kw):
    body = {"email": email, "password": "correct horse", "name": "Asha", "consent": True, **kw}
    r = c.post("/api/auth/register", json=body)
    assert r.status_code == 200, r.text
    return r.json()


@pytest.fixture()
def user(client):
    register(client)
    return client
