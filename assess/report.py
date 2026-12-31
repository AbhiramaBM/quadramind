import re
import time
import unicodedata
from datetime import date, datetime, timedelta

from fastapi import HTTPException

import db
from ai import nlp, lang as L, ollama, prompts
from engine import kb, safety, selfcare
from . import flow

SECTIONS = ["main_concerns", "emotional_patterns", "contributing_factors", "behavioural_observations", "strengths", "areas_for_attention"]
CATEGORIES = ["Stress", "Anxiety-related symptoms", "Sleep quality", "Emotional wellbeing", "Academic pressure",
              "Social and relationship difficulties", "Self-confidence", "General mood"]
LEVELS = ["not_indicated", "consider", "recommended"]
DOMAIN_WORDS = {"phq9": "low mood depressed", "gad7": "anxiety worry anxious", "pss10": "stress overwhelmed deadline pressure", "isi": "sleep insomnia"}
HELP_TEXT = {
    "consider": "Your questionnaire scores suggest it may help to talk this through with a counsellor or doctor.",
    "recommended": "Your questionnaire scores or what you wrote make it a good idea to speak with a mental health professional soon.",
}
DISCLAIMER = ("This report is a reflection built from your own answers and standard screening questionnaires. "
              "It is not a clinical diagnosis and cannot replace an assessment by a qualified professional.")


def _norm(s):
    return re.sub(r"\s+", " ", unicodedata.normalize("NFKC", s)).strip().casefold()


def _quote_ok(quote, source):
    q = _norm(quote).strip("\"'“”‘’ ")
    if len(q) < 4:
        return False
    src = _norm(source)
    parts = [p.strip() for p in re.split(r"\.\.\.|…", q) if p.strip()]
    return bool(parts) and all(len(p) >= 4 and p in src for p in parts)


def verify(items, sources):
    # sources: {turn number: user text}. Keep only findings with at least one quote that really appears there.
    kept, dropped = [], 0
    for it in items if isinstance(items, list) else []:
        if not isinstance(it, dict) or not str(it.get("text", "")).strip():
            dropped += 1
            continue
        good = []
        for ev in it.get("evidence") or []:
            try:
                n = int(ev.get("turn"))
            except (TypeError, ValueError, AttributeError):
                continue
            if n in sources and _quote_ok(str(ev.get("quote", "")), sources[n]):
                good.append({"turn": n, "quote": str(ev["quote"]).strip()})
        if good:
            kept.append({"text": str(it["text"]).strip(), "evidence": good[:3]})
        else:
            dropped += 1
    return kept, dropped


def score_card(r):
    s = kb.SCALES[r["id"]]
    bands = "; ".join(f"{b['min']} to {b['max']}: {b['label']}" for b in s["bands"])
    text = f"Bands: {bands}."
    if r["cutoff_text"]:
        text += " " + r["cutoff_text"]
    if s.get("bandsNote"):
        text += " " + s["bandsNote"]
    return {"id": r["id"], "name": r["name"], "total": r["total"], "max": r["max"], "band": r["band"], "tier": r["tier"],
            "note": text, "source": kb.cite(s["bandsSource"], f"{s['name']} score bands")}


def lang_phrase(state):
    lg = state["lang"]
    if lg["script"] == "native":
        return lg["name"]
    return "the same language and style the person used in their answers (romanized if they typed in Latin letters)"


def consistency(state, results, user):
    """Plain comparisons between things the person reported. They are shown as notes, never used to override anything."""
    notes = []
    sents = [a["sentiment"] for a in (nlp.analyze(t["answer"]) for t in state["turns"] if not t["skipped"]) if a["supported"] and a["sentiment"] is not None]
    high = [r for r in results if r["tier"] >= 2]
    if len(sents) >= 3:
        avg = sum(sents) / len(sents)
        if avg >= 0.3 and high:
            notes.append("Your written answers sounded mostly positive, while your " + " and ".join(r["name"] for r in high) +
                         " answers fell in a higher band. Both are shown as you gave them. It may help to think about which feels closer to your recent weeks.")
        if avg <= -0.3 and results and not any(r["tier"] >= 1 for r in results):
            notes.append("Your written answers sounded heavy, while your questionnaire answers fell in the lowest bands. Questionnaires only cover set topics and a set time window, so they can miss what you wrote about.")
    since = (date.today() - timedelta(days=7)).isoformat()
    moods = [m["mood"] for m in db.many("select mood from moods where user_id=? and day>=?", (user["id"], since))]
    if len(moods) >= 3:
        avg = sum(moods) / len(moods)
        if avg >= 4 and high:
            notes.append(f"Your mood check-ins this past week averaged {avg:.1f} out of 5, which is higher than the questionnaire bands might suggest.")
        if avg <= 2 and results and not any(r["tier"] >= 1 for r in results):
            notes.append(f"Your mood check-ins this past week averaged {avg:.1f} out of 5, which is lower than the questionnaire bands might suggest.")
    return notes


async def build(user, aid):
    status, state = flow.load(user["id"], aid)
    if status not in ("screening",):
        raise HTTPException(400, "Finish the conversation (and the questionnaires, or skip them) first.")
    if flow.answered(state) < 2:
        raise HTTPException(400, "There are not enough answers to write a report.")

    results = [v["result"] for v in state["scales"].values()]
    scores = [score_card(r) for r in results]

    query = " ".join(state["themes"] + state["emotions"] + [DOMAIN_WORDS[r["id"]] for r in results])
    passages = kb.retrieve(query, kinds=["coping"], k=5, min_score=0.8) if query.strip() else []
    by_id = {p["id"]: p for p in passages}

    lp = lang_phrase(state)
    msgs = prompts.report_items_messages(state["entry"], state["turns"], lp, scores, passages)
    raw = await ollama.chat_json(msgs, temperature=0.3)

    sources = {0: state["entry"]["value"]}
    for t in state["turns"]:
        if not t["skipped"]:
            sources[t["n"]] = t["answer"]

    sections, dropped = {}, 0
    for key in SECTIONS:
        sections[key], d = verify(raw.get(key), sources)
        dropped += d

    coping = []
    for c in raw.get("coping_strategies") or []:
        if not isinstance(c, dict) or not str(c.get("text", "")).strip():
            continue
        kid = c.get("kb_id")
        src = None
        if kid in by_id:
            src = kb.cite(kb.BY_ID[kid]["source"], kb.BY_ID[kid]["locator"])
        coping.append({"text": str(c["text"]).strip(), "why": str(c.get("why", "")).strip(), "source": src,
                       "kb_title": by_id[kid]["title"] if kid in by_id else None})
    recs = [{"text": str(r["text"]).strip()} for r in (raw.get("wellbeing_recommendations") or [])
            if isinstance(r, dict) and str(r.get("text", "")).strip()]

    # the overview is written only from the findings that survived checking
    points = [i["text"] for k in SECTIONS for i in sections[k]]
    summary = ""
    if points:
        try:
            out = await ollama.chat_json(prompts.report_summary_messages(points, lp), temperature=0.3)
            summary = str(out.get("summary", "")).strip()
        except ollama.AIUnavailable:
            summary = ""

    steps = [{"text": str(r["text"]).strip()} for r in (raw.get("next_steps") or []) if isinstance(r, dict) and str(r.get("text", "")).strip()][:3]
    entry = state["entry"]
    category = entry["value"] if entry["kind"] == "category" else (raw.get("category") if raw.get("category") in CATEGORIES else "Not classified")
    picks = selfcare.for_report(category, state["emotions"], scores)
    notes = consistency(state, results, user)

    scale_level, reasons = safety.from_scales(results)
    level = max(scale_level, state["risk"], key=lambda x: flow.ORDER[x])
    if level == "crisis" and not reasons:
        reasons = ["Something you wrote suggested you may be thinking about hurting yourself."]

    ph = raw.get("professional_help") if isinstance(raw.get("professional_help"), dict) else {}
    model_level = ph.get("level") if ph.get("level") in LEVELS else "not_indicated"
    floor = "recommended" if level in ("crisis", "elevated") else ("consider" if any(r["tier"] >= 2 for r in results) else "not_indicated")
    final = max(model_level, floor, key=LEVELS.index)
    text = str(ph.get("text", "")).strip() if final == model_level else ""
    if final != "not_indicated" and not text:
        text = HELP_TEXT[final]

    now = time.time()
    entry = state["entry"]
    report = {
        "created": now,
        "title": f"{entry['value'][:48]} · {datetime.fromtimestamp(now).strftime('%d %b %Y')}",
        "entry": entry,
        "language": state["lang"],
        "summary": summary,
        "sections": sections,
        "coping": coping,
        "recommendations": recs,
        "next_steps": steps,
        "selfcare": picks,
        "category": category,
        "questions": [{"n": q["n"], "question": q["question"], "answer": q["answer"], "skipped": q["skipped"]} for q in state["turns"]],
        "professional_help": {"level": final, "text": text},
        "scores": scores,
        "safety": safety.banner(level, reasons),
        "checks": {"answered": flow.answered(state), "skipped": len(state["turns"]) - flow.answered(state),
                   "findings_removed": dropped, "scales_skipped": not results,
                   "consistency": notes, "relevance_unchecked": state.get("unchecked", 0)},
        "disclaimer": DISCLAIMER,
        "saved": False,
        "id": None,
    }

    if user["save_reports"]:
        report["saved"] = True
        report["id"] = db.run("insert into reports (user_id, assessment_id, created, title, content) values (?,?,?,?,?)",
                              (user["id"], aid, now, report["title"], db.dumps(report)))
    flow.discard(user, aid)  # the raw conversation is not kept once the report exists
    return report
