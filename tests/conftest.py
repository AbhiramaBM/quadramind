import sys
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
sys.path.insert(0, str(Path(__file__).resolve().parent))

import config  # noqa: E402
from ai import ollama  # noqa: E402
import fake_ollama  # noqa: E402


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "DATA_DIR", tmp_path)
    monkeypatch.setattr(ollama, "make_client",
                        lambda: httpx.AsyncClient(transport=httpx.ASGITransport(app=fake_ollama.fake), base_url="http://fake", timeout=30))
    fake_ollama.CALLS.clear()
    import ratelimit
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
