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
    monkeypatch.setattr(config, "LLM_PROVIDER", "")
    monkeypatch.setattr(config, "LLM_BASE_URL", "")
    monkeypatch.setattr(config, "LLM_API_KEY", "")
    monkeypatch.setattr(config, "LLM_MODEL", "")
    monkeypatch.setattr(config, "EMBED_BASE_URL", "")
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
