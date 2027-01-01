import json
import re

import config
import db
from ai import lang, risk
from assess import report as rep
from conftest import register


def sse(resp):
    return [json.loads(l[6:]) for l in resp.text.split("\n\n") if l.startswith("data: ")]


# ---- auth, recovery & verification -----------------------------------------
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


def test_forgot_password_reset_and_email_verification(client):
    register(client, "recover@example.com")
    client.post("/api/auth/logout")

    # Forgot password creates a time-limited token in dev_outbox
    r = client.post("/api/auth/forgot-password", json={"email": "recover@example.com"})
    assert r.status_code == 200 and r.json()["mail_mode"] == "dev_outbox"
    mb = client.get("/api/auth/dev-mailbox").json()["items"]
    assert mb and mb[0]["to"] == "recover@example.com"
    tok = re.search(r"Reset token:\s*(\S+)", mb[0]["body"]).group(1)

    # Reset updates password and rejects token reuse
    assert client.post("/api/auth/reset-password", json={"token": tok, "password": "new secure password"}).status_code == 200
    assert client.post("/api/auth/reset-password", json={"token": tok, "password": "another password"}).status_code == 400
    assert client.post("/api/auth/login", json={"email": "recover@example.com", "password": "correct horse"}).status_code == 401
    assert client.post("/api/auth/login", json={"email": "recover@example.com", "password": "new secure password"}).status_code == 200

    # Email verification flow
    vr = client.post("/api/auth/send-verification")
    assert vr.status_code == 200
    mb2 = client.get("/api/auth/dev-mailbox").json()["items"]
    vtok = re.search(r"Verification token:\s*(\S+)", mb2[0]["body"]).group(1)
    assert client.post("/api/auth/verify-email", json={"token": vtok}).status_code == 200
    assert client.get("/api/auth/me").json()["email_verified"] is True


def test_smtp_never_fakes_success_when_unconfigured(client, monkeypatch):
    register(client, "smtp@example.com")
    monkeypatch.setattr(config, "MAIL_MODE", "smtp")
    monkeypatch.setattr(config, "SMTP_HOST", "")
    r = client.post("/api/auth/forgot-password", json={"email": "smtp@example.com"})
    assert r.status_code == 503
    assert client.get("/api/auth/dev-mailbox").status_code == 404


def test_state_changing_calls_need_header(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "DATA_DIR", tmp_path)
    import app as app_mod
    from fastapi.testclient import TestClient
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


# ---- language & risk -------------------------------------------------------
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


# ---- QuadraMinds Companion (retrieval + attribution + persistence) ---------
def test_companion_overthinking_retrieval_and_attribution(user):
    tid = user.post("/api/companion/threads").json()["id"]
    ev = sse(user.post(f"/api/companion/threads/{tid}/messages", json={"content": "I keep overthinking everything."}))
    text = "".join(e["t"] for e in ev if e["type"] == "token")
    done = ev[-1]
    assert done["type"] == "done"
    assert done["topic"] == "Overthinking"
    assert done["source_mode"] == "knowledge_engine"
    assert done["references"] and done["references"][0]["verified"]
    assert done["references"][0]["author"] and done["references"][0]["source_title"]
    assert done["followups"] and done["related_topics"]
    assert "overthink" in text.lower() or "rumination" in text.lower()

    msgs = user.get(f"/api/companion/threads/{tid}/messages").json()["messages"]
    assert [m["role"] for m in msgs] == ["user", "assistant"]
    assert msgs[1]["created"] and msgs[1]["references"] and msgs[1]["followups"]
    assert user.get("/api/companion/threads").json()[0]["title"].startswith("I keep overthinking")


def test_companion_adapts_to_different_inputs(user):
    t1 = user.post("/api/companion/threads").json()["id"]
    t2 = user.post("/api/companion/threads").json()["id"]
    e1 = sse(user.post(f"/api/companion/threads/{t1}/messages", json={"content": "I cannot sleep at night and stay awake worrying"}))[-1]
    e2 = sse(user.post(f"/api/companion/threads/{t2}/messages", json={"content": "I procrastinate and put off important work"}))[-1]
    assert e1["topic"] != e2["topic"]
    assert e1["references"][0]["knowledge_id"] != e2["references"][0]["knowledge_id"]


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


# ---- assessment & reports --------------------------------------------------
def test_questions_follow_answers_and_stop_adaptively(user):
    q = user.post("/api/assess", json={"kind": "feeling", "value": "Overthinking"}).json()
    aid, seen = q["id"], [q["question"]["text"]]
    for i in range(config.MAX_QUESTIONS):
        ans = f"my answer number {i} about exams and deadlines"
        q = user.post(f"/api/assess/{aid}/answer", json={"text": ans, "kind": "text"}).json()
        if q["status"] != "active":
            break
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


def test_elevated_risk_shows_banner(user):
    q = user.post("/api/assess", json={"kind": "feeling", "value": "Sad"}).json()
    r = user.post(f"/api/assess/{q['id']}/answer", json={"text": "I feel hopeless and nothing matters anymore", "kind": "text"}).json()
    assert r["risk"] == "elevated" and r["safety"]["helplines"]["india"]


def test_screening_suggestions_are_validated_and_verbatim(user):
    q = user.post("/api/assess", json={"kind": "feeling", "value": "Anxious"}).json()
    aid = q["id"]
    for t in ["I worry constantly", "Hard to relax", "Restless at night"]:
        user.post(f"/api/assess/{aid}/answer", json={"text": t, "kind": "text"})
    user.post(f"/api/assess/{aid}/finish")
    s = user.get(f"/api/assess/{aid}/screening").json()
    assert "gad7" in [x["id"] for x in s["suggested"]]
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
    assert r["scores"][0]["total"] == 14 and r["scores"][0]["band"] == "Moderate"
    assert r["scores"][0]["source"]["book_title"]
    assert r["professional_help"]["level"] == "consider"
    assert r["summary"] and "not a clinical diagnosis" in r["disclaimer"]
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
    r = user.post(f"/api/assess/{aid}/report").json()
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


# ---- wellbeing, account, voice, status -------------------------------------
def test_mood_journal_progress(user):
    assert user.put("/api/mood", json={"day": "2026-12-14", "mood": 2, "stress": 4, "sleep_hours": 5.5, "habits": ["breaks"], "tags": ["tired"], "note": "x"}).status_code == 200
    user.put("/api/mood", json={"day": "2026-12-14", "mood": 4, "stress": 2, "sleep_hours": 7.5, "habits": ["exercise"]})
    rows = user.get("/api/mood?days=400").json()
    assert rows[0]["mood"] == 4 and rows[0]["sleep_hours"] == 7.5 and rows[0]["habits"] == ["exercise"]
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
    h = client.get("/api/health").json()
    assert h["ok"] is True and h["mode"] == "knowledge_engine"
    assert client.get("/api/status").status_code == 401
    register(client)
    s = client.get("/api/status").json()
    assert s["knowledge"]["ready"] and s["knowledge"]["entries"] >= 40 and s["knowledge"]["topics"] == 20
    assert s["engine"]["mode"] == "knowledge_engine"
    assert s["engine"]["external_ai"] is False and s["engine"]["local_llm"] is False


def _sse_done(resp):
    ev = [json.loads(line[6:]) for line in resp.text.split("\n\n") if line.startswith("data: ")]
    text = "".join(e["t"] for e in ev if e["type"] == "token")
    return text, ev[-1]


def test_companion_feedback_history_and_profile(client):
    register(client)
    t = client.post("/api/companion/threads").json()
    client.patch(f"/api/companion/threads/{t['id']}", json={"title": "Rumination Check"})
    text, done = _sse_done(client.post(f"/api/companion/threads/{t['id']}/messages", json={"content": "I keep overthinking everything late at night."}))
    assert done["type"] == "done" and done["source_mode"] == "knowledge_engine"
    assert done["topic"] in ("Overthinking", "Cognitive distortions", "Cognitive psychology", "Anxiety education", "Sleep psychology")
    assert done["emotion_state"]
    assert text
    fb = client.post(f"/api/companion/messages/{done['id']}/feedback", json={"feedback": 1}).json()
    assert fb["ok"] is True and fb["feedback"] == 1
    hist = client.get("/api/companion/history?q=Rumination").json()
    assert any(x["id"] == t["id"] and x["message_count"] >= 2 for x in hist["items"])
    prof = client.get("/api/account/profile").json()
    assert prof["stats"]["chats"] >= 1 and prof["stats"]["messages"] >= 1


def test_multilingual_companion_response(client):
    register(client)
    t = client.post("/api/companion/threads").json()
    text, done = _sse_done(client.post(f"/api/companion/threads/{t['id']}/messages", json={"content": "मुझे बहुत तनाव और चिंता महसूस हो रही है"}))
    assert done["language"] == "hi"
    assert any("\u0900" <= ch <= "\u097f" for ch in text)
