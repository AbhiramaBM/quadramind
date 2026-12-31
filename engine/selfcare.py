import json
import time
from collections import Counter
from datetime import date, timedelta

import config
import db
from ai import nlp
from engine import kb

LIBRARY = json.loads((config.ROOT / "kb" / "selfcare.json").read_text(encoding="utf-8"))
BY_ID = {a["id"]: a for a in LIBRARY}
CATEGORIES = ["breathing", "reflection", "study_break", "sleep", "physical", "journaling", "relaxation"]
MOOD_TAG = {"study": "study", "sleep": "sleep", "alone": "loneliness", "tired": "tiredness", "work": "stress", "money": "stress",
            "family": "relationship", "friends": "social", "health": "stress", "calm": "calm"}
SCALE_TAGS = {"phq9": ["sadness", "low_mood"], "gad7": ["anxiety"], "pss10": ["stress"], "isi": ["sleep", "tiredness"]}


def public(a):
    out = {k: a[k] for k in ("id", "title", "category", "minutes", "why", "steps", "tags")}
    out["source"] = kb.cite(kb.BY_ID[a["kb_id"]]["source"], kb.BY_ID[a["kb_id"]]["locator"]) if a.get("kb_id") in kb.BY_ID else None
    return out


def interests_of(u):
    return [x for x in (u.get("interests") or "").split(",") if x in CATEGORIES]


def _signals(u):
    uid = u["id"]
    sig = []  # (tag, weight, reason)
    since = (date.today() - timedelta(days=14)).isoformat()
    moods = db.many("select mood, tags from moods where user_id=? and day>=?", (uid, since))
    if moods:
        avg = sum(m["mood"] for m in moods) / len(moods)
        if len(moods) >= 3 and avg <= 2.5:
            for t in ("sadness", "low_mood", "tiredness"):
                sig.append((t, 1.5, f"your mood check-ins over the last 2 weeks average {avg:.1f} out of 5"))
        tags = Counter(t for m in moods for t in m["tags"].split(",") if t)
        for t, n in tags.items():
            if t in MOOD_TAG:
                sig.append((MOOD_TAG[t], 1.0, f"you tagged \"{t}\" on {n} check-in{'s' if n > 1 else ''}"))
    for r in db.many("select content from reports where user_id=? order by created desc limit 3", (uid,)):
        c = json.loads(r["content"])
        for s in c.get("scores", []):
            if s["tier"] >= 1:
                for t in SCALE_TAGS.get(s["id"], []):
                    sig.append((t, 2.0, f"your {s['name']} result in a recent report was in the \"{s['band']}\" band"))
        a = nlp.analyze(c["entry"]["value"])
        for e in a["emotions"]:
            sig.append((e, 1.5, f"a recent assessment started from \"{c['entry']['value'][:40]}\""))
    for j in db.many("select title, body from journal where user_id=? and private=0 order by created desc limit 10", (uid,)):
        for e in nlp.analyze(j["title"] + " " + j["body"])["emotions"]:
            sig.append((e, 0.7, "recent journal entries mention it"))
    chat = db.many("select m.emotion from messages m join threads t on t.id=m.thread_id where t.user_id=? and m.role='user' and m.emotion!='' order by m.id desc limit 40", (uid,))
    cc = Counter(e for r in chat for e in r["emotion"].split(",") if e)
    for e, n in cc.items():
        sig.append((e, min(1.5, 0.4 * n), f"it came up {n} time{'s' if n > 1 else ''} in your recent companion chats"))
    return sig


def recommend(u, limit=6):
    sig = _signals(u)
    mine = set(interests_of(u))
    recent = Counter(r["activity_id"] for r in db.many("select activity_id from selfcare_log where user_id=? and done_at>?", (u["id"], time.time() - 7 * 86400)))
    scored = []
    for a in LIBRARY:
        score, why = 0.0, []
        for tag, w, reason in sig:
            if tag in a["tags"]:
                score += w
                if reason not in why:
                    why.append(reason)
        if a["category"] in mine:
            score += 1.5
            why.append("it is a kind of activity you said you like")
        score -= 2 * recent.get(a["id"], 0)
        scored.append((score, a, why))
    scored.sort(key=lambda x: -x[0])
    out = []
    for score, a, why in scored[:limit]:
        if score <= 0 and sig:
            continue
        item = public(a)
        item["reasons"] = why[:3] if why else ["a general starter. There is not enough history yet to personalise this"]
        item["done_recently"] = recent.get(a["id"], 0)
        out.append(item)
    return {"based_on": "your check-ins, reports, journal themes, chats and interests" if sig or mine else "nothing yet", "items": out}


CATEGORY_TAGS = {
    "Stress": ["stress"], "Anxiety-related symptoms": ["anxiety"], "Sleep quality": ["sleep", "tiredness"],
    "Emotional wellbeing": ["sadness"], "Academic pressure": ["study", "stress"],
    "Social and relationship difficulties": ["loneliness", "social", "relationship"],
    "Self-confidence": ["low_confidence"], "General mood": ["sadness", "low_mood"],
}


def for_report(category, emotion_words, scores, limit=4):
    """Library picks for one report: category, the model's English emotion words, and scale bands at tier 1 or above."""
    want = {}
    for t in CATEGORY_TAGS.get(category, []):
        want[t] = f"the report category is \"{category}\""
    for w in emotion_words:
        e = nlp._WORD2EMO.get(w.lower())
        if e:
            want.setdefault(e, f"\"{w}\" came up in your answers")
    for s in scores:
        if s["tier"] >= 1:
            for t in SCALE_TAGS.get(s["id"], []):
                want.setdefault(t, f"your {s['name']} result was in the \"{s['band']}\" band")
    ranked = sorted(LIBRARY, key=lambda a: -sum(1 for t in a["tags"] if t in want))
    out = []
    for a in ranked:
        hit = [want[t] for t in a["tags"] if t in want]
        if not hit:
            break
        item = public(a)
        item["reasons"] = list(dict.fromkeys(hit))[:2]
        out.append(item)
        if len(out) >= limit:
            break
    return out
