import json
import time

from fastapi import HTTPException

import config
import db
from ai import lang as L, ollama, prompts, risk
from engine import kb, safety, scales as sc

DIMS = ["what", "when", "impact", "triggers", "coping", "support"]
ORDER = {"none": 0, "elevated": 1, "crisis": 2}


def blank(entry, lang):
    return {
        "entry": entry, "lang": lang, "turns": [], "pending": None,
        "themes": [], "emotions": [], "coverage": {d: 0.0 for d in DIMS},
        "risk": "none", "enough": False,
        "suggested": None, "scales": {}, "scales_skipped": False,
    }


def load(uid, aid):
    row = db.one("select * from assessments where id=? and user_id=?", (aid, uid))
    if not row:
        raise HTTPException(404, "Assessment not found.")
    return row["status"], json.loads(row["state"])


def save(aid, status, state):
    db.run("update assessments set status=?, state=?, updated=? where id=?", (status, db.dumps(state), time.time(), aid))


def answered(state):
    return sum(1 for t in state["turns"] if not t.get("skipped"))


def progress(state, status):
    if status != "active":
        return 100
    cov = sum(state["coverage"].values()) / len(DIMS)
    return int(min(95, round(100 * max(answered(state) / 8, cov))))


def view(aid, status, state):
    p = state["pending"]
    return {
        "id": aid, "status": status, "entry": state["entry"], "lang": state["lang"],
        "question": ({"text": p["question"], "type": p["type"], "options": p["options"]} if p else None),
        "asked": len(state["turns"]), "answered": answered(state),
        "min": config.MIN_QUESTIONS, "max": config.MAX_QUESTIONS,
        "progress": progress(state, status),
        "risk": state["risk"],
        "safety": safety.banner(state["risk"]) if state["risk"] != "none" else None,
    }


def _merge(state, raw):
    nxt = raw.get("next") or {}
    q = str(nxt.get("question", "")).strip()
    if not q:
        raise ollama.AIUnavailable("The model did not return a question. Try again.", "bad_json")
    qtype = nxt.get("type") if nxt.get("type") in ("open", "choice") else "open"
    opts = [str(o).strip() for o in (nxt.get("options") or []) if str(o).strip()][:5]
    if qtype == "choice" and len(opts) < 2:
        qtype, opts = "open", []
    pending = {"question": q, "type": qtype, "options": opts if qtype == "choice" else []}

    for key, field in (("themes", "themes"), ("emotions", "emotions")):
        for w in raw.get(field) or []:
            w = str(w).strip().lower()[:40]
            if w and w not in state[key]:
                state[key].append(w)
        state[key] = state[key][:20]

    cov = raw.get("coverage") or {}
    for d in DIMS:
        try:
            state["coverage"][d] = max(0.0, min(1.0, float(cov.get(d, state["coverage"][d]))))
        except (TypeError, ValueError):
            pass
    lvl = str(raw.get("risk", "none")).lower()
    if ORDER.get(lvl, 0) > ORDER[state["risk"]]:
        state["risk"] = lvl
    state["enough"] = bool(raw.get("enough"))
    return pending


async def ask_next(state, pref):
    msgs = prompts.next_question_messages(state["entry"], state["turns"], L.rule(state["lang"], pref), state["coverage"])
    raw = await ollama.chat_json(msgs, temperature=0.6)
    return _merge(state, raw)


async def start(user, kind, value, pref):
    value = value.strip()
    if not value:
        raise HTTPException(400, "Choose or write what you would like to explore.")
    lang = L.resolve(value, pref)
    state = blank({"kind": kind, "value": value[:1500]}, lang)
    if risk.keyword(value):
        state["risk"] = "crisis"
    state["pending"] = await ask_next(state, pref)
    now = time.time()
    aid = db.run("insert into assessments (user_id, created, updated, status, state) values (?,?,?,?,?)",
                 (user["id"], now, now, "active", db.dumps(state)))
    return view(aid, "active", state)


def _done(state):
    n = len(state["turns"])
    cov = sum(state["coverage"].values()) / len(DIMS)
    if n >= config.MAX_QUESTIONS:
        return True
    return answered(state) >= config.MIN_QUESTIONS and (state["enough"] or cov >= 0.75)


async def answer(user, aid, text, kind, pref):
    status, state = load(user["id"], aid)
    if status != "active" or not state["pending"]:
        raise HTTPException(400, "This conversation is not waiting for an answer.")
    skipped = kind == "skip"
    text = (text or "").strip()
    if not skipped and not text:
        raise HTTPException(400, "Write or pick an answer, or skip this one.")

    p = state["pending"]
    state["turns"].append({
        "n": len(state["turns"]) + 1, "question": p["question"], "qtype": p["type"], "options": p["options"],
        "answer": None if skipped else text[:2000], "kind": kind, "skipped": skipped,
    })
    if not skipped:
        if risk.keyword(text):
            state["risk"] = "crisis"
        d = L.detect(text)
        if d["code"]:
            state["lang"] = d

    if len(state["turns"]) >= config.MAX_QUESTIONS:
        state["pending"], new_status = None, "screening"
    else:
        state["pending"] = await ask_next(state, pref)
        if _done(state):
            state["pending"], new_status = None, "screening"
        else:
            new_status = "active"
    save(aid, new_status, state)
    return view(aid, new_status, state)


def finish(user, aid):
    status, state = load(user["id"], aid)
    if status == "active":
        if answered(state) < 2:
            raise HTTPException(400, "Answer at least two questions first so the report has something to stand on.")
        state["pending"] = None
        save(aid, "screening", state)
        status = "screening"
    return view(aid, status, state)


def scale_card(sid):
    s = kb.SCALES[sid]
    return {"id": sid, "name": s["name"], "measures": s["measures"]}


async def screening(user, aid, pref):
    status, state = load(user["id"], aid)
    if status not in ("screening", "active"):
        raise HTTPException(400, "Screening is not available for this assessment.")
    if status == "active":
        raise HTTPException(400, "Finish the questions first.")
    if state["suggested"] is None:
        lang_name = state["lang"]["name"] or "English"
        try:
            out = await ollama.chat_json(prompts.instruments_messages(state["entry"], state["turns"], lang_name), temperature=0.2)
        except ollama.AIUnavailable:
            out = {}
        picks, seen = [], set()
        for it in out.get("instruments") or []:
            sid = str(it.get("id", "")).lower()
            if sid in kb.SCALES and sid not in seen:
                seen.add(sid)
                picks.append({"id": sid, "reason": str(it.get("reason", ""))[:300]})
        state["suggested"] = picks[:3]
        save(aid, status, state)
    return {
        "suggested": [{**scale_card(x["id"]), "reason": x["reason"], "done": x["id"] in state["scales"]} for x in state["suggested"]],
        "others": [{**scale_card(s), "done": s in state["scales"]} for s in kb.SCALES if s not in {x["id"] for x in state["suggested"]}],
        "english_note": state["lang"]["code"] != "en",
    }


def scale_detail(user, aid, sid):
    status, state = load(user["id"], aid)
    if sid not in kb.SCALES:
        raise HTTPException(404, "Unknown questionnaire.")
    saved = (state["scales"].get(sid) or {}).get("responses", {})
    return {**sc.public(sid), "saved": saved}


def submit_scale(user, aid, sid, responses):
    status, state = load(user["id"], aid)
    if status != "screening":
        raise HTTPException(400, "Questionnaires come after the conversation.")
    if sid not in kb.SCALES:
        raise HTTPException(404, "Unknown questionnaire.")
    try:
        result = sc.score(sid, responses)
    except ValueError as e:
        raise HTTPException(400, str(e))
    state["scales"][sid] = {"responses": responses, "result": result}
    if result["safety_item"]:
        state["risk"] = "crisis"
    save(aid, status, state)
    return {"saved": True, "safety": safety.banner("crisis", ["You marked the last item on the PHQ-9."]) if result["safety_item"] else None}


def skip_scales(user, aid):
    status, state = load(user["id"], aid)
    state["scales_skipped"] = True
    save(aid, status, state)
    return {"ok": True}


def discard(user, aid):
    db.run("delete from assessments where id=? and user_id=?", (aid, user["id"]))
    return {"ok": True}


def listing(user):
    rows = db.many("select id, created, status, state from assessments where user_id=? order by updated desc", (user["id"],))
    out = []
    for r in rows:
        st = json.loads(r["state"])
        out.append({"id": r["id"], "created": r["created"], "status": r["status"], "entry": st["entry"],
                    "answered": answered(st)})
    return out
