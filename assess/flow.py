"""Adaptive Psychological Assessment Flow (LLM-free native engine).

Uses NLP signals, 6-dimension coverage tracking, and the curated psychology knowledge base
to generate context-aware, non-repetitive, non-diagnostic follow-up questions and suggest
relevant validated screening instruments (PHQ-9, GAD-7, PSS-10, ISI).
"""
import difflib
import json
import re
import time

from fastapi import HTTPException

import config
import db
from ai import companion_engine, lang as L, nlp, risk
from engine import kb, retrieval, safety, scales as sc

DIMS = ["what", "when", "impact", "triggers", "coping", "support"]
ORDER = {"none": 0, "elevated": 1, "crisis": 2}


def blank(entry, lang):
    return {
        "entry": entry,
        "lang": lang,
        "turns": [],
        "pending": None,
        "themes": [],
        "emotions": [],
        "coverage": {d: 0.0 for d in DIMS},
        "risk": "none",
        "enough": False,
        "suggested": None,
        "scales": {},
        "scales_skipped": False,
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
        "id": aid,
        "status": status,
        "entry": state["entry"],
        "lang": state["lang"],
        "question": ({"text": p["question"], "type": p["type"], "options": p["options"]} if p else None),
        "asked": len(state["turns"]),
        "answered": answered(state),
        "min": config.MIN_QUESTIONS,
        "max": config.MAX_QUESTIONS,
        "progress": progress(state, status),
        "risk": state["risk"],
        "safety": safety.banner(state["risk"]) if state["risk"] != "none" else None,
    }


def _same(a, b):
    na, nb = re.sub(r"[^\w\s]", "", a.lower()), re.sub(r"[^\w\s]", "", b.lower())
    wa, wb = set(na.split()), set(nb.split())
    jac = len(wa & wb) / max(1, len(wa | wb))
    return difflib.SequenceMatcher(None, na, nb).ratio() >= 0.85 or jac >= 0.75


DIAGNOSTIC = re.compile(r"\b(do you have|are you suffering from|diagnos\w*|bipolar|schizophren\w*|ptsd|ocd|adhd|borderline personality|clinical depression)\b", re.I)
DIMENSION_CUES = re.compile(r"\b(how (long|often|much|many)|when|who|what (usually|do you do|helps?)|support|sleep|affect\w*|impact|trigger\w*)\b", re.I)
WORD = re.compile(r"[a-z]{4,}")


def _words(s):
    return set(WORD.findall(s.lower())) - nlp.STOP


def _problem(state, nxt, asked):
    q = str((nxt or {}).get("question", "")).strip()
    if not 8 <= len(q) <= 300:
        return "it was empty or the wrong length", True
    if q.count("?") + q.count("\uff1f") > 2:
        return "it asked several things at once", True
    if DIAGNOSTIC.search(q):
        return "it used diagnostic wording", True
    if any(_same(q, a) for a in asked):
        return "it repeated an earlier question", "dup"
    last = next((t["answer"] for t in reversed(state["turns"]) if not t["skipped"]), state["entry"]["value"])
    if L.detect(q)["script"] == "latin" and L.detect(last)["script"] == "latin" and not DIMENSION_CUES.search(q):
        anchors = _words(state["entry"]["value"]) | _words(last) | {w for th in state["themes"] for w in _words(th)}
        if anchors and not (_words(q) & anchors):
            return "it did not connect to what the person said", "soft"
    return None, False


def _short_anchor(text):
    t = re.sub(r"\s+", " ", (text or "").strip())
    if not t:
        return "what you shared"
    words = t.split()
    out = " ".join(words[:8])
    return out + ("..." if len(words) > 8 else "")


def _update_signals(state, text):
    if not text:
        return
    a = nlp.analyze(text)
    for e in a.get("emotions") or []:
        if e not in state["emotions"]:
            state["emotions"].append(e)
    topic, _ = companion_engine.classify_topic(text)
    for w in retrieval.extract_keywords(text, top_n=4) + [topic.lower()]:
        if w and w not in state["themes"]:
            state["themes"].append(w)
    state["themes"] = state["themes"][:20]
    state["emotions"] = state["emotions"][:20]

    low = text.lower()
    if any(w in low for w in ("feel", "worry", "stress", "sad", "sleep", "overthink", "problem", "hard", "pressure")) or len(state["turns"]) >= 1:
        state["coverage"]["what"] = max(state["coverage"]["what"], 0.7)
    if re.search(r"\b(day|days|week|weeks|month|months|year|years|often|daily|always|nightly|since|started|lately|recently)\b", low):
        state["coverage"]["when"] = max(state["coverage"]["when"], 0.85)
    if re.search(r"\b(work|study|studies|exam|sleep|focus|friend|family|routine|energy|appetite|affect|grade|job)\b", low):
        state["coverage"]["impact"] = max(state["coverage"]["impact"], 0.8)
    if re.search(r"\b(trigger|because|when|before|after|deadline|argument|pressure|alone|night|news|conflict)\b", low):
        state["coverage"]["triggers"] = max(state["coverage"]["triggers"], 0.8)
    if re.search(r"\b(try|tried|walk|breath|talk|ignore|avoid|scroll|journal|music|rest|nothing|cope|help)\b", low):
        state["coverage"]["coping"] = max(state["coverage"]["coping"], 0.8)
    if re.search(r"\b(friend|friends|family|parent|parents|partner|counsellor|teacher|nobody|alone|support|trust)\b", low):
        state["coverage"]["support"] = max(state["coverage"]["support"], 0.8)


def _question_for_dim(dim, anchor, n):
    if dim == "what":
        return {
            "question": f"You mentioned “{anchor}” — what part of that feels heaviest or hardest to carry right now?",
            "type": "open",
            "options": [],
        }
    if dim == "when":
        return {
            "question": f"Thinking about “{anchor}”, how long has this been going on and how often does it show up in a week?",
            "type": "choice",
            "options": ["Just the last few days", "1 to 2 weeks", "Several weeks", "A month or longer"],
        }
    if dim == "impact":
        return {
            "question": f"How has “{anchor}” been affecting your sleep, energy, or daily studies/work?",
            "type": "choice",
            "options": ["Barely affecting them", "Affecting sleep or energy a little", "Getting in the way most days", "Making everyday tasks very hard"],
        }
    if dim == "triggers":
        return {
            "question": f"When “{anchor}” comes up, what usually sets off the heavier moments?",
            "type": "open",
            "options": [],
        }
    if dim == "coping":
        return {
            "question": f"When “{anchor}” feels intense, what have you tried so far to cope or steady yourself?",
            "type": "choice",
            "options": ["Talking to someone", "Distracting or avoiding it", "Breathing, resting, or walking", "Nothing has helped much yet"],
        }
    return {
        "question": f"Looking at “{anchor}”, who around you knows how things have been going, or feels safe to talk to?",
        "type": "open",
        "options": [],
    }


async def ask_next(state, pref):
    asked = [t["question"] for t in state["turns"]]
    last_ans = next((t["answer"] for t in reversed(state["turns"]) if not t["skipped"]), state["entry"]["value"])
    anchor = _short_anchor(last_ans)

    if state["risk"] == "crisis" and not any("safe right now" in q.lower() for q in asked):
        return {
            "question": "You shared something really painful just now. Are you somewhere safe right now, and is someone near you that you can reach out to?",
            "type": "open",
            "options": [],
        }

    # Pick lowest-coverage dimension not yet targeted
    ordered_dims = sorted(DIMS, key=lambda d: state["coverage"][d])
    for dim in ordered_dims:
        cand = _question_for_dim(dim, anchor, len(state["turns"]))
        reason, _ = _problem(state, cand, asked)
        if not reason:
            state["coverage"][dim] = max(state["coverage"][dim], 0.45)
            return cand

    # Fallback dimension-anchored follow-up
    fallback = {
        "question": f"Is there anything else about “{anchor}” that feels important to include before we look at screening options?",
        "type": "open",
        "options": [],
    }
    reason, kind = _problem(state, fallback, asked)
    if reason and kind == "dup" and answered(state) >= config.MIN_QUESTIONS:
        return None
    return fallback


async def start(user, kind, value, pref):
    value = value.strip()
    if not value:
        raise HTTPException(400, "Choose or write what you would like to explore.")
    lang = L.resolve(value, pref)
    state = blank({"kind": kind, "value": value[:1500]}, lang)
    if risk.keyword(value):
        state["risk"] = "crisis"
    _update_signals(state, value)
    state["pending"] = await ask_next(state, pref)
    now = time.time()
    aid = db.run(
        "insert into assessments (user_id, created, updated, status, state) values (?,?,?,?,?)",
        (user["id"], now, now, "active", db.dumps(state)),
    )
    return view(aid, "active", state)


def _done(state):
    n = len(state["turns"])
    cov = sum(state["coverage"].values()) / len(DIMS)
    if n >= config.MAX_QUESTIONS:
        return True
    return answered(state) >= config.MIN_QUESTIONS and cov >= 0.72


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
        "n": len(state["turns"]) + 1,
        "question": p["question"],
        "qtype": p["type"],
        "options": p["options"],
        "answer": None if skipped else text[:2000],
        "kind": kind,
        "skipped": skipped,
    })
    if not skipped:
        lvl = await risk.level(text)
        if ORDER.get(lvl, 0) > ORDER[state["risk"]]:
            state["risk"] = lvl
        _update_signals(state, text)
        d = L.detect(text)
        if d["code"]:
            state["lang"] = d

    if len(state["turns"]) >= config.MAX_QUESTIONS or _done(state):
        state["pending"], new_status = None, "screening"
    else:
        state["pending"] = await ask_next(state, pref)
        if state["pending"] is None:
            new_status = "screening"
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


def _suggest_scales(state):
    joined = " ".join(
        [state["entry"]["value"]]
        + [t["answer"] for t in state["turns"] if not t["skipped"] and t.get("answer")]
        + state.get("themes", [])
        + state.get("emotions", [])
    ).lower()

    picks = []
    rules = [
        ("phq9", ("sad", "low", "empty", "hopeless", "depress", "interest", "unmotivated", "tired"),
         "You described low mood, low energy, or losing interest in things."),
        ("gad7", ("anxious", "anxiety", "worry", "worrying", "overthink", "panic", "nervous", "tense", "restless"),
         "You mentioned persistent worry, nervousness, or feeling on edge."),
        ("pss10", ("stress", "stressed", "overload", "overwhelmed", "deadline", "pressure", "burnout", "academic", "work"),
         "You described feeling overloaded or under ongoing pressure."),
        ("isi", ("sleep", "insomnia", "awake", "night", "waking", "sleepless"),
         "Sleep difficulties came up in your answers."),
    ]
    for sid, kws, reason in rules:
        if any(k in joined for k in kws):
            picks.append({"id": sid, "reason": reason})
    if not picks:
        picks.append({"id": "pss10", "reason": "A brief check on perceived stress over the past month."})
    return picks[:3]


async def screening(user, aid, pref):
    status, state = load(user["id"], aid)
    if status not in ("screening", "active"):
        raise HTTPException(400, "Screening is not available for this assessment.")
    if status == "active":
        raise HTTPException(400, "Finish the questions first.")
    if state["suggested"] is None:
        state["suggested"] = _suggest_scales(state)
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
    return {
        "saved": True,
        "safety": safety.banner("crisis", ["You marked the last item on the PHQ-9."]) if result["safety_item"] else None,
    }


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
        out.append({"id": r["id"], "created": r["created"], "status": r["status"], "entry": st["entry"], "answered": answered(st)})
    return out
