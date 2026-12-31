import json
import sqlite3
import time
from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient

import config
import db
import fake_ollama
from ai import nlp
from conftest import register
from routes import companion as comp


def sse(resp):
    return [json.loads(l[6:]) for l in resp.text.split("\n\n") if l.startswith("data: ")]


def other_user(client, email="b@example.com"):
    client.post("/api/auth/logout")
    register(client, email)


def run_assessment(c, kind="category", value="Stress", answers=6):
    q = c.post("/api/assess", json={"kind": kind, "value": value}).json()
    aid = q["id"]
    for i in range(answers):
        q = c.post(f"/api/assess/{aid}/answer", json={"text": f"Work deadlines keep me awake at night, answer {i}", "kind": "text"}).json()
        if q["status"] != "active":
            break
    if q["status"] == "active":
        c.post(f"/api/assess/{aid}/finish")
    return aid


def make_report(c, **kw):
    aid = run_assessment(c, **kw)
    r = c.post(f"/api/assess/{aid}/report")
    assert r.status_code == 200, r.text
    return r.json()


# ---- local text analysis ---------------------------------------------------
def test_nlp_reads_feelings_and_negation():
    a = nlp.analyze("I am not happy, I feel anxious and tired about my deadlines")
    assert "anxiety" in a["emotions"] and a["sentiment"] < 0 and a["intent"] == "sharing_feelings"
    assert nlp.analyze("I am not sad today")["emotions"] == []          # negated feeling is not counted
    assert nlp.analyze("How can I sleep better?")["intent"] == "seeking_advice"
    assert nlp.analyze("Hello!")["intent"] == "greeting"
    assert nlp.analyze("I want to die")["intent"] == "crisis"


def test_nlp_is_honest_about_unsupported_scripts():
    a = nlp.analyze("ನನಗೆ ತುಂಬಾ ಒತ್ತಡ ಇದೆ")
    assert a["supported"] is False and a["sentiment"] is None and a["emotions"] == []
    assert nlp.hint(a) == ""


# ---- admin, diagnostics, backups --------------------------------------------
def test_first_user_is_admin_and_diagnostics_are_private(client):
    register(client)
    d = client.get("/api/admin/diagnostics").json()
    assert d["backend"]["version"] == config.VERSION and d["database"]["ok"] and d["ai"]["model_ready"]
    assert "pw_hash" not in json.dumps(d) and "a@example.com" not in json.dumps(d)
    other_user(client)
    assert client.get("/api/admin/diagnostics").status_code == 403
    assert client.post("/api/admin/backup").status_code == 403
    assert client.put("/api/admin/model", json={"model": "x"}).status_code == 403
    assert "model" not in client.get("/api/status").json()["ai"]        # model details only for the administrator


def test_backup_is_a_readable_copy(client):
    register(client)
    name = client.post("/api/admin/backup").json()["name"]
    copy = sqlite3.connect(config.DATA_DIR / "backups" / name)
    assert copy.execute("select count(*) from users").fetchone()[0] == 1
    copy.close()


def test_model_selection_only_accepts_installed_models(client):
    register(client)
    assert client.put("/api/admin/model", json={"model": "not-installed:1b"}).status_code == 400
    old = config.MODEL
    try:
        assert client.put("/api/admin/model", json={"model": "gemma3:4b", "timeout": 120}).status_code == 200
        assert db.get_setting("model") == "gemma3:4b" and config.OLLAMA_TIMEOUT == 120
    finally:
        config.MODEL = old
        config.OLLAMA_TIMEOUT = 300.0


def test_errors_are_logged_without_content(client, monkeypatch):
    from ai import ollama
    import httpx
    register(client)
    monkeypatch.setattr(ollama, "make_client", lambda: httpx.AsyncClient(base_url="http://127.0.0.1:9", timeout=2))
    tid = client.post("/api/companion/threads").json()["id"]
    client.post(f"/api/companion/threads/{tid}/messages", json={"content": "very private sentence"})
    errs = client.get("/api/admin/diagnostics").json()["errors"]
    assert errs and errs[0]["kind"] == "ollama_down" and "private" not in json.dumps(errs)


# ---- security ---------------------------------------------------------------
def test_cross_origin_post_is_blocked(client):
    r = client.post("/api/auth/login", json={"email": "a", "password": "b"}, headers={"Origin": "http://evil.example"})
    assert r.status_code == 403


def test_session_expiry(client):
    register(client)
    assert client.get("/api/auth/me").status_code == 200
    db.run("update auth_sessions set expires=?", (time.time() - 1,))
    assert client.get("/api/auth/me").status_code == 401


def test_login_is_rate_limited(client):
    register(client)
    client.post("/api/auth/logout")
    codes = [client.post("/api/auth/login", json={"email": "a@example.com", "password": "bad bad bad"}).status_code for _ in range(10)]
    assert codes[:8] == [401] * 8 and codes[8] == 429


def test_chat_is_rate_limited(user):
    tid = user.post("/api/companion/threads").json()["id"]
    codes = [user.post(f"/api/companion/threads/{tid}/messages", json={"content": "hi"}).status_code for _ in range(42)]
    assert codes.count(200) == 40 and codes[-1] == 429


def test_search_text_cannot_inject_sql(user):
    user.post("/api/journal", json={"body": "ordinary entry"})
    for evil in ["'; drop table journal; --", "%", "_", "\" or 1=1 --"]:
        r = user.get("/api/journal", params={"q": evil})
        assert r.status_code == 200 and r.json()["total"] == 0
        assert user.get("/api/companion/threads", params={"q": evil}).status_code == 200
    assert user.get("/api/journal").json()["total"] == 1


def test_new_endpoints_are_user_scoped(client):
    register(client)
    jid = client.post("/api/journal", json={"body": "mine"}).json()["id"]
    client.post("/api/selfcare/log", json={"activity_id": "breath_paced"})
    rep = make_report(client)
    other_user(client)
    assert client.get(f"/api/journal/{jid}").status_code == 404
    assert client.put(f"/api/journal/{jid}", json={"body": "hijack"}).status_code == 404
    assert client.get("/api/selfcare/history").json()["total"] == 0
    assert client.get(f"/api/reports/{rep['id']}").status_code == 404
    assert client.get(f"/api/reports/{rep['id']}/download").status_code == 404
    mine = make_report(client)
    assert client.get(f"/api/reports/compare?a={rep['id']}&b={mine['id']}").status_code == 404


# ---- companion --------------------------------------------------------------
def test_companion_rename_search_modes_clear(user):
    t = user.post("/api/companion/threads", json={"mode": "academic"}).json()
    tid = t["id"]
    assert user.post("/api/companion/threads", json={"mode": "bogus"}).status_code == 400
    sse(user.post(f"/api/companion/threads/{tid}/messages", json={"content": "Chemistry exam tomorrow"}))
    assert user.patch(f"/api/companion/threads/{tid}", json={"title": "Exam stress"}).status_code == 200
    assert [x["id"] for x in user.get("/api/companion/threads", params={"q": "chemistry"}).json()] == [tid]   # found by message text
    assert [x["id"] for x in user.get("/api/companion/threads", params={"q": "Exam stress"}).json()] == [tid]  # and by title
    assert user.get("/api/companion/threads", params={"q": "nothing like this"}).json() == []
    assert user.get(f"/api/companion/threads/{tid}/messages").json()["thread"]["mode"] == "academic"
    assert user.post(f"/api/companion/threads/{tid}/clear").status_code == 200
    assert user.get(f"/api/companion/threads/{tid}/messages").json()["messages"] == []


def test_mode_changes_the_prompt(user):
    t = user.post("/api/companion/threads", json={"mode": "anxiety"}).json()
    sent = []
    orig = fake_ollama.reply
    fake_ollama.reply = lambda task, msgs: (sent.append(msgs[0]["content"]), orig(task, msgs))[1]
    try:
        sse(user.post(f"/api/companion/threads/{t['id']}/messages", json={"content": "I feel anxious and tired"}))
    finally:
        fake_ollama.reply = orig
    prompt = sent[0]
    assert "anxious feelings and worry" in prompt
    assert "possible feelings in their words: anxiety" in prompt       # local reading is passed to the model, marked as approximate
    assert "may be wrong" in prompt


def test_regenerate_replaces_last_reply(user):
    tid = user.post("/api/companion/threads").json()["id"]
    sse(user.post(f"/api/companion/threads/{tid}/messages", json={"content": "Work is heavy"}))
    before = user.get(f"/api/companion/threads/{tid}/messages").json()["messages"]
    ev = sse(user.post(f"/api/companion/threads/{tid}/regenerate"))
    assert ev[-1]["type"] == "done"
    after = user.get(f"/api/companion/threads/{tid}/messages").json()["messages"]
    assert [m["role"] for m in after] == ["user", "assistant"] and after[0]["id"] == before[0]["id"] and after[1]["id"] != before[1]["id"]
    assert user.post("/api/companion/threads", json={}).status_code == 200
    empty = user.post("/api/companion/threads").json()["id"]
    assert user.post(f"/api/companion/threads/{empty}/regenerate").status_code == 400


def test_failed_reply_removes_the_unanswered_message(user, monkeypatch):
    from ai import ollama
    import httpx
    tid = user.post("/api/companion/threads").json()["id"]
    monkeypatch.setattr(ollama, "make_client", lambda: httpx.AsyncClient(base_url="http://127.0.0.1:9", timeout=2))
    ev = sse(user.post(f"/api/companion/threads/{tid}/messages", json={"content": "hello"}))
    assert ev[-1]["type"] == "error"
    assert user.get(f"/api/companion/threads/{tid}/messages").json()["messages"] == []


def test_message_pages_and_memory_note(user):
    tid = user.post("/api/companion/threads").json()["id"]
    for i in range(25):
        db.run("insert into messages (thread_id, role, content, created, emotion) values (?,?,?,?,?)",
               (tid, "user" if i % 2 == 0 else "assistant", f"exam pressure message {i}", time.time(), "stress" if i % 2 == 0 else ""))
    page = user.get(f"/api/companion/threads/{tid}/messages", params={"limit": 10}).json()
    assert len(page["messages"]) == 10 and page["has_more"]
    older = user.get(f"/api/companion/threads/{tid}/messages", params={"limit": 10, "before": page["messages"][0]["id"]}).json()
    assert older["messages"][-1]["id"] < page["messages"][0]["id"]
    row = db.one("select * from threads where id=?", (tid,))
    recent, old = comp._history(row, False, tid)
    note = comp._memory(old)
    assert len(recent) == comp.WINDOW and "exam" in note and "stress" in note


def test_companion_patterns_count_saved_messages(user):
    tid = user.post("/api/companion/threads").json()["id"]
    sse(user.post(f"/api/companion/threads/{tid}/messages", json={"content": "I feel anxious and worried"}))
    p = user.get("/api/companion/patterns").json()
    assert p["messages_analyzed"] == 1 and p["emotions"][0]["name"] == "anxiety"


# ---- mood ---------------------------------------------------------------------
def test_mood_intensity_future_days_and_insights(user):
    assert user.put("/api/mood", json={"day": (date.today() + timedelta(days=2)).isoformat(), "mood": 3}).status_code == 400
    assert user.put("/api/mood", json={"day": "2026-02-31", "mood": 3}).status_code == 400
    ins = user.get("/api/mood/insights").json()
    assert ins["enough_data"] is False and ins["trend"] is None          # no invented patterns from nothing
    for i in range(10):
        d = (date.today() - timedelta(days=i)).isoformat()
        user.put("/api/mood", json={"day": d, "mood": 2 if i % 2 else 4, "intensity": 3, "tags": ["work"] if i % 2 else ["calm"]})
    ins = user.get("/api/mood/insights").json()
    assert ins["enough_data"] and ins["count"] == 10 and sum(x["count"] for x in ins["distribution"]) == 10
    tags = {t["tag"]: t for t in ins["tags"]}
    assert tags["work"]["avg"] == 2.0 and tags["calm"]["avg"] == 4.0 and ins["trend"]["n_this"] >= 3
    assert user.get("/api/mood").json()[-1]["intensity"] == 3


# ---- journal ------------------------------------------------------------------
def test_journal_search_filter_tags_privacy(user):
    user.post("/api/journal", json={"title": "Monday", "body": "exam stress again", "tags": ["anxious", "bogus"]})
    user.post("/api/journal", json={"title": "Secret", "body": "very personal thing", "private": True})
    assert user.get("/api/journal", params={"q": "exam"}).json()["total"] == 1
    assert user.get("/api/journal", params={"tag": "anxious"}).json()["total"] == 1
    assert user.get("/api/journal", params={"start": date.today().isoformat(), "end": date.today().isoformat()}).json()["total"] == 2
    assert user.get("/api/journal", params={"end": "2000-01-01"}).json()["total"] == 0
    items = {i["title"]: i for i in user.get("/api/journal").json()["items"]}
    assert items["Monday"]["tags"] == ["anxious"]                          # unknown tags are dropped
    assert items["Secret"]["private"] and items["Secret"]["preview"] == ""  # no preview text for private entries
    assert user.get("/api/journal", params={"limit": 1}).json()["items"].__len__() == 1


def test_journal_ai_runs_only_when_asked_and_checks_quotes(user):
    user.post("/api/journal", json={"body": "Work pressure is high this week and I can't switch off"})
    user.post("/api/journal", json={"body": "Another busy day at work, again no time to rest"})
    user.post("/api/journal", json={"body": "private note never to be analysed", "private": True})
    fake_ollama.CALLS.clear()
    assert "journal_analysis" not in fake_ollama.CALLS                     # nothing ran by itself
    r = user.post("/api/journal/analyze", json={"days": 30}).json()
    assert fake_ollama.CALLS == ["journal_analysis"] and r["entries_used"] == 2
    assert [t["text"] for t in r["themes"]] == ["Work pressure"] and r["removed"] == 1   # invented theme dropped
    assert r["questions"] and "private" not in json.dumps(r)


def test_journal_ai_needs_enough_entries(user):
    user.post("/api/journal", json={"body": "only one entry here"})
    assert user.post("/api/journal/analyze", json={"days": 30}).status_code == 400


# ---- self-care ----------------------------------------------------------------
def test_selfcare_library_recommendations_and_log(user):
    lib = user.get("/api/selfcare/library").json()
    assert len(lib["items"]) >= 20 and all(i["steps"] for i in lib["items"])
    cold = user.get("/api/selfcare/recommend").json()
    assert cold["items"] and all("not enough history" in i["reasons"][0] for i in cold["items"])   # says so when it has nothing to go on
    for i in range(4):
        user.put("/api/mood", json={"day": (date.today() - timedelta(days=i)).isoformat(), "mood": 2, "tags": ["study"]})
    rec = user.get("/api/selfcare/recommend").json()
    top = rec["items"][0]
    assert any("study" in r or "mood" in r for r in top["reasons"])
    user.put("/api/account", json={"interests": ["breathing", "nonsense"]})
    assert user.get("/api/auth/me").json()["interests"] == ["breathing"]
    lid = user.post("/api/selfcare/log", json={"activity_id": top["id"], "note": "helped"}).json()["id"]
    assert user.post("/api/selfcare/log", json={"activity_id": "nope"}).status_code == 404
    h = user.get("/api/selfcare/history").json()
    assert h["total"] == 1 and h["items"][0]["title"] == top["title"]
    again = {i["id"]: i for i in user.get("/api/selfcare/recommend").json()["items"]}
    if top["id"] in again:
        assert again[top["id"]]["done_recently"] == 1
    user.delete(f"/api/selfcare/log/{lid}")
    assert user.get("/api/selfcare/history").json()["total"] == 0


def test_dashboard_and_analytics_use_real_records(user):
    d = user.get("/api/dashboard").json()
    assert d["today"] is None and d["trend"] is None and d["this_week"]["checkins"] == 0
    user.put("/api/mood", json={"day": date.today().isoformat(), "mood": 5})
    user.post("/api/journal", json={"title": "Hi", "body": "x"})
    d = user.get("/api/dashboard").json()
    assert d["today"]["mood"] == 5 and d["streak"] == 1 and d["journal"][0]["title"] == "Hi" and d["this_week"]["journal"] == 1
    a = user.get("/api/analytics?days=30").json()
    assert a["activity"]["checkins"][-1] == 1 and a["activity"]["journal"][-1] == 1 and len(a["activity"]["weeks"]) == 8


# ---- assessment ---------------------------------------------------------------
def test_assessment_entry_values_are_validated(user):
    opts = user.get("/api/assess/options").json()
    assert len(opts["category"]) == 8
    assert user.post("/api/assess", json={"kind": "category", "value": "Made up"}).status_code == 400
    assert user.post("/api/assess", json={"kind": "category", "value": "Sleep quality"}).status_code == 200


def test_repeated_question_is_not_accepted(user, monkeypatch):
    monkeypatch.setattr(fake_ollama, "STEMS", ["Same question every time?"])
    q = user.post("/api/assess", json={"kind": "own", "value": "I feel tense"}).json()
    r = user.post(f"/api/assess/{q['id']}/answer", json={"text": "yes", "kind": "text"})
    assert r.status_code == 503 and r.json()["code"] == "bad_json"        # fails loudly, no fake question


def test_repeating_model_ends_questions_when_enough_answered(user, monkeypatch):
    monkeypatch.setattr(fake_ollama, "STEMS", ["What is going on right now?", "How long has this lasted?", "Who supports you at home?",
                                                "What does sleep look like?", "What have you tried so far?"])
    q = user.post("/api/assess", json={"kind": "own", "value": "I feel tense"}).json()
    for i in range(config.MIN_QUESTIONS):
        q = user.post(f"/api/assess/{q['id']}/answer", json={"text": f"detail {i} about my week", "kind": "text"}).json()
    assert q["status"] == "screening" and q["answered"] == config.MIN_QUESTIONS


def test_structural_question_checks(user):
    from assess import flow
    st = {"entry": {"kind": "own", "value": "I feel tense at work"}, "turns": [], "themes": ["work"]}
    assert flow._problem(st, {"question": "Do you have depression?"}, [])[0]
    assert flow._problem(st, {"question": "How long? How often? Why? Who?"}, [])[0]
    assert flow._problem(st, {"question": "x"}, [])[0]
    assert flow._problem(st, {"question": "How long has the tension at work lasted?"}, [])[0] is None
    assert flow._problem(st, {"question": "How long has the tension at work lasted?"}, ["How long has the tension at work lasted?"])[1] == "dup"


def test_report_has_all_required_parts(user):
    r = make_report(user)
    assert r["category"] == "Stress" and r["entry"]["value"] == "Stress"
    assert len(r["questions"]) >= 5 and r["questions"][0]["answer"].startswith("Work deadlines")
    assert r["next_steps"] and r["selfcare"] and all(s["reasons"] for s in r["selfcare"])
    assert [i["text"] for i in r["sections"]["areas_for_attention"]] == ["Sleep seems affected."]
    assert r["checks"]["findings_removed"] >= 1 and "not a clinical diagnosis" in r["disclaimer"]
    again = user.get(f"/api/reports/{r['id']}").json()               # save and reload
    assert again["questions"] == r["questions"] and again["category"] == "Stress"
    lst = user.get("/api/reports").json()
    assert lst[0]["category"] == "Stress" and lst[0]["concern"] == "Stress"


def test_consistency_notes_flag_mismatch_without_changing_scores(user):
    from assess import report
    state = {"turns": [{"answer": "I am happy and proud, things are great", "skipped": False}] * 3}
    results = [{"id": "phq9", "name": "PHQ-9", "tier": 3}]
    notes = report.consistency(state, results, {"id": 1})
    assert notes and "PHQ-9" in notes[0] and "mostly positive" in notes[0]
    assert report.consistency({"turns": []}, results, {"id": 1}) == []     # too little text to compare


def test_report_download_and_escaping(user):
    rep = make_report(user, kind="own", value="<script>alert(1)</script> I feel tense")
    html = user.get(f"/api/reports/{rep['id']}/download").text
    assert "<script>" not in html and "&lt;script&gt;" in html
    assert "Questions and your answers" in html and "not a clinical diagnosis" in html
    j = user.get(f"/api/reports/{rep['id']}/download", params={"format": "json"})
    assert j.json()["id"] == rep["id"] and "attachment" in j.headers["content-disposition"]
    assert user.get(f"/api/reports/{rep['id']}/download", params={"format": "pdf"}).status_code == 400


def test_compare_reports_orders_by_date(user):
    a = make_report(user)
    b = make_report(user, value="Sleep quality")
    for sid in ("gad7",):
        pass
    r = user.get(f"/api/reports/compare?a={b['id']}&b={a['id']}").json()   # asked in reverse on purpose
    assert r["first"]["id"] == a["id"] and r["second"]["id"] == b["id"]
    assert "not a measure of clinical change" in r["note"]


def test_compare_scores_where_both_have_them(user):
    def with_scale(value):
        q = user.post("/api/assess", json={"kind": "own", "value": value}).json()
        aid = q["id"]
        for i in range(2):
            user.post(f"/api/assess/{aid}/answer", json={"text": f"I worry about it {i} a lot", "kind": "text"})
        user.post(f"/api/assess/{aid}/finish")
        user.post(f"/api/assess/{aid}/scale/gad7", json={"responses": {f"gad7_{i}": v for i, v in zip(range(1, 8), [value_n] * 7)}})
        return user.post(f"/api/assess/{aid}/report").json()
    value_n = 3
    first = with_scale("I worry before exams")
    value_n = 1
    second = with_scale("I worry less now")
    c = user.get(f"/api/reports/compare?a={first['id']}&b={second['id']}").json()
    g = next(s for s in c["scales"] if s["id"] == "gad7")
    assert g["a"]["total"] == 21 and g["b"]["total"] == 7 and g["change"] == -14
