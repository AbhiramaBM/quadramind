import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from engine import adaptive, db, guard, kb, scales, signals  # noqa: E402


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(db, "DB_PATH", tmp_path / "t.db")
    import app as app_mod
    with TestClient(app_mod.app) as c:
        yield c


def all_items(scale_id, value):
    return {it["id"]: value for it in kb.SCALES[scale_id]["items"]}


def test_phq9_bounds():
    assert scales.score("phq9", all_items("phq9", 0))["band"] == "Minimal or none"
    top = scales.score("phq9", all_items("phq9", 3))
    assert top["total"] == 27 and top["band"] == "Severe"
    assert scales.score("phq9", {**all_items("phq9", 0), "phq9_1": 3, "phq9_2": 3, "phq9_3": 3, "phq9_4": 1})["total"] == 10


def test_gad7_cutoff():
    r = scales.score("gad7", {**all_items("gad7", 1), "gad7_1": 2, "gad7_2": 2, "gad7_3": 2})
    assert r["total"] == 10 and r["cutoff_met"] is True and r["band"] == "Moderate"


def test_pss10_reverse_items():
    # all 4s: six straight items give 24, four reversed items give 0
    r = scales.score("pss10", all_items("pss10", 4))
    assert r["total"] == 24
    assert scales.score("pss10", all_items("pss10", 0))["total"] == 16


def test_isi_bands():
    assert scales.score("isi", all_items("isi", 4))["total"] == 28
    assert scales.score("isi", all_items("isi", 2))["band"] == "Subthreshold insomnia"


def test_missing_or_bad_item_rejected():
    items = all_items("gad7", 1)
    items.pop("gad7_4")
    with pytest.raises(ValueError):
        scales.score("gad7", items)
    with pytest.raises(ValueError):
        scales.score("gad7", {**all_items("gad7", 1), "gad7_1": 7})


def test_negation_and_crisis():
    r = signals.extract("I am not sad, just can't switch off with deadlines", [])
    assert r["domains"]["lowMood"]["raw"] == 0
    assert r["domains"]["burnout"]["raw"] > 0
    assert signals.extract("some days I want to die", [])["crisis"]


def test_duration_parsing():
    assert signals.find_duration("it has been like this for 3 weeks")["days"] == 21
    assert signals.find_duration("for a couple of months")["bucket"] == "sustained"
    assert signals.find_duration("nothing about time")["bucket"] == "unknown"


def test_adaptive_respects_limits():
    pri = signals.extract("worried all the time and tense", [])["priors"]
    answers = []
    for _ in range(20):
        st = adaptive.status(pri, answers, "gentle")
        if st["done"]:
            break
        answers.append({"id": st["next"]["id"], "value": 1})
    assert 4 <= len(answers) <= 7


def test_retrieval_is_grounded():
    hits = kb.retrieve("worry anxious tense", domain="anxiety", kinds=["coping"])
    assert hits and all(h["source"]["book_title"] for h in hits)
    assert kb.retrieve("quantum chromodynamics lattice", domain="anxiety") == []


def test_guard_swaps_unsourced_block():
    dropped = []
    out = guard.clean_blocks([{"kind": "retrieved", "title": "made up", "text": "x", "source": None}], dropped)
    assert out[0]["kind"] == "unavailable" and dropped == ["made up"]


def test_every_concept_has_real_source():
    for c in kb.CONCEPTS:
        assert c["source"] in kb.SOURCES and c["locator"]
    for q in kb.QUESTIONS["questions"]:
        assert q["ref"] in kb.BY_ID


def run_flow(client, text, cues, fill, impact):
    sid = client.post("/api/session").json()["id"]
    d = client.post(f"/api/session/{sid}/stage1", json={"entry_text": text, "cues": cues}).json()
    while d["stage2"]["question"]:
        d = client.post(f"/api/session/{sid}/answer", json={"id": d["stage2"]["question"]["id"], "value": 2}).json()
    for s in d["stage3"]["scales"]:
        r = client.post(f"/api/session/{sid}/scale/{s['id']}", json={"responses": {it["id"]: fill for it in s["items"]}})
        assert r.status_code == 200
    client.post(f"/api/session/{sid}/impact", json=impact)
    return sid, d


def test_full_flow_and_persistence(client):
    sid, d = run_flow(client, "Deadlines are crushing me and I wake up tired, for 3 weeks", ["overwhelmed"], 1,
                      {"duration": "2w_3m", "functional": 1})
    assert 4 <= len(d["stage2"]["answers"]) <= 7
    rep = client.post(f"/api/session/{sid}/report").json()
    assert rep["guard"]["ok"] and rep["citations"]
    for p in rep["patterns"]:
        for b in p["blocks"] + p["steps"]:
            assert b["kind"] != "retrieved" or b["source"]["edition_or_year"]
    again = client.get(f"/api/session/{sid}").json()
    assert again["report"]["generated_at"] == rep["generated_at"]
    assert client.get("/api/history").json()


def test_report_blocked_until_scales_done(client):
    sid = client.post("/api/session").json()["id"]
    client.post(f"/api/session/{sid}/stage1", json={"entry_text": "worried and tense", "cues": []})
    assert client.post(f"/api/session/{sid}/report").status_code == 400


def test_item9_triggers_crisis(client):
    sid = client.post("/api/session").json()["id"]
    d = client.post(f"/api/session/{sid}/stage1", json={"entry_text": "everything feels empty and flat, nothing matters", "cues": ["disconnected"]}).json()
    while d["stage2"]["question"]:
        d = client.post(f"/api/session/{sid}/answer", json={"id": d["stage2"]["question"]["id"], "value": 3}).json()
    ids = [s["id"] for s in d["stage3"]["scales"]]
    assert "phq9" in ids
    for s in d["stage3"]["scales"]:
        resp = {it["id"]: 1 for it in s["items"]}
        if s["id"] == "phq9":
            resp["phq9_9"] = 1
        out = client.post(f"/api/session/{sid}/scale/{s['id']}", json={"responses": resp}).json()
        if s["id"] == "phq9":
            assert out["crisis"]["level"] == "crisis"
    client.post(f"/api/session/{sid}/impact", json={"duration": "gt3m", "functional": 2})
    rep = client.post(f"/api/session/{sid}/report").json()
    assert rep["escalation"]["level"] == "crisis"
    assert rep["escalation"]["helplines"]["emergency"]["number"] == "112"


def test_short_duration_flag(client):
    sid, _ = run_flow(client, "empty and numb, can't enjoy anything", ["disconnected"], 3, {"duration": "lt2w", "functional": 2})
    rep = client.post(f"/api/session/{sid}/report").json()
    assert any(f["id"].startswith("short_window") for f in rep["agreement"]["flags"])
