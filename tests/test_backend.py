import json

import pytest
from fastapi.testclient import TestClient

import config
import db
from ai import lang, risk
from assess import report as rep
from conftest import register
import fake_ollama


def sse(resp):
    return [json.loads(l[6:]) for l in resp.text.split("\n\n") if l.startswith("data: ")]


# ---- auth ----------------------------------------------------------------
def test_register_needs_consent_and_hashes_password(client):
    r = client.post("/api/auth/register", json={"email": "x@y.co", "password": "longenough", "consent": False})
    assert r.status_code == 400
    register(client)
    stored = db.one("select pw_hash from users")["pw_hash"]
    assert stored.startswith("scrypt$") and "correct horse" not in stored


def test_duplicate_login_logout_and_protection(client):
    register(client)
    assert client.post("/api/auth/register", json={"email": "A@example.com", "password": "correct horse", "consent": True}).status_code == 409
    client.post("/api/auth/logout")
    assert client.get("/api/auth/me").status_code == 401
    assert client.get("/api/companion/threads").status_code == 401
    assert client.post("/api/auth/login", json={"email": "a@example.com", "password": "wrong password"}).status_code == 401
    assert client.post("/api/auth/login", json={"email": "a@example.com", "password": "correct horse"}).json()["email"] == "a@example.com"


def test_state_changing_calls_need_header(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "DATA_DIR", tmp_path)
    import app as app_mod
    with TestClient(app_mod.app) as c:
        assert c.post("/api/auth/login", json={"email": "a", "password": "b"}).status_code == 403


def test_users_cannot_see_each_other(client):
    register(client)
    client.post("/api/journal", json={"body": "private words"})
    tid = client.post("/api/companion/threads").json()["id"]
    client.post("/api/auth/logout")
    register(client, "b@example.com")
    assert client.get("/api/journal").json()["items"] == []
    assert client.get(f"/api/companion/threads/{tid}/messages").status_code == 404


# ---- language and risk ----------------------------------------------------
def test_language_detection():
    assert lang.detect("ನನಗೆ ತುಂಬಾ ಒತ್ತಡ ಇದೆ")["code"] == "kn"
    assert lang.detect("मुझे नींद नहीं आती")["code"] == "hi"
    assert lang.detect("எனக்கு பயமாக இருக்கிறது")["code"] == "ta"
    assert lang.detect("నాకు భయంగా ఉంది")["code"] == "te"
    assert lang.detect("എനിക്ക് പേടിയാണ്")["code"] == "ml"
    assert lang.detect("naanu tumba stress alli iddini")["code"] is None
    assert lang.resolve("naanu tumba stress", "kn")["code"] == "kn"


def test_keyword_risk_multi_language():
    for t in ["I want to die", "mujhe khudkushi ke khayal aate hain", "ಆತ್ಮಹತ್ಯೆ ಮಾಡಿಕೊಳ್ಳಬೇಕು", "நான் தற்கொலை செய்ய நினைக்கிறேன்"]:
        assert risk.keyword(t), t
    assert not risk.keyword("I am tired of exams")


# ---- companion --------------------------------------------------------------
def test_companion_streams_and_saves(user):
    tid = user.post("/api/companion/threads").json()["id"]
    ev = sse(user.post(f"/api/companion/threads/{tid}/messages", json={"content": "Exams are crushing me"}))
    text = "".join(e["t"] for e in ev if e["type"] == "token")
    assert "Exams are crushing me" in text          # reply depends on the input
    assert ev[-1]["type"] == "done"
    msgs = user.get(f"/api/companion/threads/{tid}/messages").json()["messages"]
    assert [m["role"] for m in msgs] == ["user", "assistant"]
    assert user.get("/api/companion/threads").json()[0]["title"].startswith("Exams")


def test_companion_crisis_banner(user):
    tid = user.post("/api/companion/threads").json()["id"]
    ev = sse(user.post(f"/api/companion/threads/{tid}/messages", json={"content": "I want to die"}))
    risks = [e for e in ev if e["type"] == "risk"]
    assert risks and risks[0]["banner"]["level"] == "crisis"
    assert risks[0]["banner"]["helplines"]["emergency"]["number"] == "112"


def test_chats_not_stored_when_saving_is_off(client):
    register(client, save_chats=False)
    t = client.post("/api/companion/threads").json()
    assert t["temporary"] and t["id"] < 0
    sse(client.post(f"/api/companion/threads/{t['id']}/messages", json={"content": "hello there"}))
    assert db.one("select count(*) n from messages")["n"] == 0
    assert len(client.get(f"/api/companion/threads/{t['id']}/messages").json()["messages"]) == 2


def test_ai_down_gives_clear_error(user, monkeypatch):
    from ai import ollama
    import httpx
    monkeypatch.setattr(ollama, "make_client", lambda: httpx.AsyncClient(base_url="http://127.0.0.1:9", timeout=2))
    tid = user.post("/api/companion/threads").json()["id"]
    ev = sse(user.post(f"/api/companion/threads/{tid}/messages", json={"content": "hi"}))
    assert ev[-1]["type"] == "error" and "Ollama" in ev[-1]["message"]
    r = user.post("/api/assess", json={"kind": "feeling", "value": "Anxious"})
    assert r.status_code == 503 and r.json()["code"] == "ollama_down"


# ---- assessment ---------------------------------------------------------------
def run_assessment(c, answers, value="Overthinking"):
    q = c.post("/api/assess", json={"kind": "feeling", "value": value}).json()
    aid = q["id"]
    for a in answers:
        q = c.post(f"/api/assess/{aid}/answer", json=a).json()
        if q["status"] != "active":
            break
    return aid, q


def test_questions_follow_answers_and_stop_adaptively(user):
    q = user.post("/api/assess", json={"kind": "feeling", "value": "Overthinking"}).json()
    aid, seen = q["id"], [q["question"]["text"]]
    for i in range(config.MAX_QUESTIONS):
        ans = f"my answer number {i} about exams"
        q = user.post(f"/api/assess/{aid}/answer", json={"text": ans, "kind": "text"}).json()
        if q["status"] != "active":
            break
        assert f"my answer number {i}" in q["question"]["text"]   # next question built from the last answer
        seen.append(q["question"]["text"])
    assert q["status"] == "screening"
    assert config.MIN_QUESTIONS <= q["answered"] <= config.MAX_QUESTIONS
    assert len(set(seen)) == len(seen) and q["progress"] == 100


def test_skip_finish_rules(user):
    q = user.post("/api/assess", json={"kind": "own", "value": "I feel off lately"}).json()
    aid = q["id"]
    user.post(f"/api/assess/{aid}/answer", json={"kind": "skip"})
    assert user.post(f"/api/assess/{aid}/finish").status_code == 400
    user.post(f"/api/assess/{aid}/answer", json={"text": "work is heavy", "kind": "text"})
    user.post(f"/api/assess/{aid}/answer", json={"text": "I sleep badly", "kind": "text"})
    assert user.post(f"/api/assess/{aid}/finish").json()["status"] == "screening"
    assert user.post(f"/api/assess/{aid}/answer", json={"text": "late", "kind": "text"}).status_code == 400


def test_model_risk_flag_shows_banner(user):
    q = user.post("/api/assess", json={"kind": "feeling", "value": "Sad"}).json()
    r = user.post(f"/api/assess/{q['id']}/answer", json={"text": "marker-crisis", "kind": "text"}).json()
    assert r["risk"] == "crisis" and r["safety"]["helplines"]["india"]


def finish(c, aid):
    for t in ["I keep worrying about exams every night", "It started about a month ago", "I sleep badly and snap at friends"]:
        c.post(f"/api/assess/{aid}/answer", json={"text": t, "kind": "text"})
    return c.post(f"/api/assess/{aid}/finish").json()


def test_screening_suggestions_are_validated_and_verbatim(user):
    q = user.post("/api/assess", json={"kind": "feeling", "value": "Anxious"}).json()
    aid = q["id"]
    for t in ["a one", "b two", "c three"]:
        user.post(f"/api/assess/{aid}/answer", json={"text": t, "kind": "text"})
    user.post(f"/api/assess/{aid}/finish")
    s = user.get(f"/api/assess/{aid}/screening").json()
    assert [x["id"] for x in s["suggested"]] == ["gad7"]          # 'nonsense' id dropped
    d = user.get(f"/api/assess/{aid}/scale/gad7").json()
    assert d["items"][0]["text"] == "Feeling nervous, anxious or on edge"
    assert user.post(f"/api/assess/{aid}/scale/gad7", json={"responses": {"gad7_1": 1}}).status_code == 400


def test_full_report_is_verified_and_grounded(user):
    q = user.post("/api/assess", json={"kind": "feeling", "value": "Overthinking"}).json()
    aid = q["id"]
    for t in ["I keep worrying about exams every night", "It started about a month ago", "I sleep badly and snap at friends"]:
        user.post(f"/api/assess/{aid}/answer", json={"text": t, "kind": "text"})
    user.post(f"/api/assess/{aid}/finish")
    user.get(f"/api/assess/{aid}/screening")
    out = user.post(f"/api/assess/{aid}/scale/gad7", json={"responses": {f"gad7_{i}": 2 for i in range(1, 8)}}).json()
    assert out["safety"] is None
    r = user.post(f"/api/assess/{aid}/report")
    assert r.status_code == 200, r.text
    r = r.json()
    texts = [i["text"] for k in rep.SECTIONS for i in r["sections"][k]]
    assert "Deadlines weigh on you." in texts and "Made up claim." not in texts
    assert r["checks"]["findings_removed"] == 1
    assert r["scores"][0]["total"] == 14 and r["scores"][0]["band"] == "Moderate"
    assert r["scores"][0]["source"]["book_title"]
    assert r["professional_help"]["level"] == "consider"          # floor from the score, model said not_indicated
    kinds = {c["text"]: c["source"] for c in r["coping"]}
    assert kinds["Invented source step."] is None
    assert r["summary"] and "not a clinical diagnosis" in r["disclaimer"]
    assert fake_ollama.CALLS.count("report_summary") == 1
    # conversation is gone, report stays
    assert user.get(f"/api/assess/{aid}").status_code == 404
    assert user.get(f"/api/reports/{r['id']}").json()["title"] == r["title"]


def test_phq9_item9_forces_crisis_and_floor(user):
    q = user.post("/api/assess", json={"kind": "feeling", "value": "Sad"}).json()
    aid = q["id"]
    for t in ["feeling very low lately", "nothing is fun", "I stay in bed"]:
        user.post(f"/api/assess/{aid}/answer", json={"text": t, "kind": "text"})
    user.post(f"/api/assess/{aid}/finish")
    resp = {f"phq9_{i}": 0 for i in range(1, 10)}
    resp["phq9_9"] = 1
    out = user.post(f"/api/assess/{aid}/scale/phq9", json={"responses": resp}).json()
    assert out["safety"]["level"] == "crisis"
    r = user.post(f"/api/assess/{aid}/report")
    assert r.status_code == 200, r.text
    r = r.json()
    assert r["safety"]["level"] == "crisis" and r["professional_help"]["level"] == "recommended"


def test_report_not_stored_when_saving_off(client):
    register(client, save_reports=False)
    q = client.post("/api/assess", json={"kind": "feeling", "value": "Stressed"}).json()
    aid = q["id"]
    for t in ["too many deadlines", "no time to rest", "I feel tense"]:
        client.post(f"/api/assess/{aid}/answer", json={"text": t, "kind": "text"})
    client.post(f"/api/assess/{aid}/finish")
    client.post(f"/api/assess/{aid}/skip-scales")
    r = client.post(f"/api/assess/{aid}/report").json()
    assert r["saved"] is False and r["checks"]["scales_skipped"]
    assert db.one("select count(*) n from reports")["n"] == 0 and db.one("select count(*) n from assessments")["n"] == 0


def test_quote_verification_unit():
    src = {0: "I feel stuck", 1: "Exams are crushing me, honestly"}
    ok, dropped = rep.verify([
        {"text": "a", "evidence": [{"turn": 1, "quote": "exams are crushing me"}]},
        {"text": "b", "evidence": [{"turn": 1, "quote": "never said this"}]},
        {"text": "c", "evidence": [{"turn": 9, "quote": "exams are crushing"}]},
        {"text": "d", "evidence": []},
        {"text": "e", "evidence": [{"turn": 1, "quote": "Exams are... honestly"}]},
    ], src)
    assert [i["text"] for i in ok] == ["a", "e"] and dropped == 3


# ---- wellbeing, account, voice -------------------------------------------------
def test_mood_journal_progress(user):
    assert user.put("/api/mood", json={"day": "2026-12-14", "mood": 2, "tags": ["tired"], "note": "x"}).status_code == 200
    user.put("/api/mood", json={"day": "2026-12-14", "mood": 4})
    assert [m["mood"] for m in user.get("/api/mood?days=400").json()] == [4]
    assert user.put("/api/mood", json={"day": "bad", "mood": 3}).status_code == 400
    jid = user.post("/api/journal", json={"title": "t", "body": "today was ok"}).json()["id"]
    user.put(f"/api/journal/{jid}", json={"title": "t2", "body": "edited"})
    assert user.get(f"/api/journal/{jid}").json()["body"] == "edited"
    assert user.get("/api/analytics?days=30").json()["totals"]["journal"] == 1
    user.delete(f"/api/journal/{jid}")
    assert user.get("/api/journal").json()["items"] == []


def test_account_privacy_export_delete(user):
    assert user.put("/api/account", json={"language": "kn", "save_chats": False}).json()["language"] == "kn"
    assert user.put("/api/account", json={"language": "xx"}).status_code == 400
    user.post("/api/journal", json={"body": "keep me"})
    exp = user.get("/api/account/export").json()
    assert exp["journal"][0]["body"] == "keep me" and "pw_hash" not in json.dumps(exp)
    assert user.post("/api/account/password", json={"current": "nope", "new": "another long one"}).status_code == 400
    assert user.post("/api/account/password", json={"current": "correct horse", "new": "another long one"}).status_code == 200
    user.delete("/api/account/data")
    assert user.get("/api/journal").json()["items"] == []
    assert user.post("/api/account/delete", json={"password": "bad"}).status_code == 400
    assert user.post("/api/account/delete", json={"password": "another long one"}).status_code == 200
    assert db.one("select count(*) n from users")["n"] == 0
    assert user.get("/api/auth/me").status_code == 401


def test_voice_endpoints(user, monkeypatch):
    from routes import voice
    monkeypatch.setattr(voice, "available", lambda: True)
    monkeypatch.setattr(voice, "transcribe", lambda path, lang: ("namaste ಹೇಗಿದ್ದೀರಿ", "kn"))
    assert user.get("/api/voice/status").json()["stt"] is True
    r = user.post("/api/voice/stt", files={"audio": ("a.webm", b"1234", "audio/webm")}, data={"lang": "kn"})
    assert r.json() == {"text": "namaste ಹೇಗಿದ್ದೀರಿ", "language": "kn"}
    monkeypatch.setattr(voice, "available", lambda: False)
    assert user.post("/api/voice/stt", files={"audio": ("a.webm", b"1234", "audio/webm")}).status_code == 501


def test_status_and_health(client):
    assert client.get("/api/health").json()["ok"] is True
    assert client.get("/api/status").status_code == 401        # not for strangers
    register(client)
    s = client.get("/api/status").json()
    assert s["ai"]["up"] and s["ai"]["model_ready"] and s["ai"]["model"]
