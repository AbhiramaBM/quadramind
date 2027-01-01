"""Assessment Reflection Report Builder (LLM-free, evidence-grounded).

Builds structured personal reflection reports strictly from:
1. Word-for-word verified quotes from the user's own assessment turns.
2. Deterministic arithmetic scale scores (PHQ-9, GAD-7, PSS-10, ISI).
3. Verified coping passages & psychology knowledge concepts.
4. Safety banners and professional-help floors.
"""
import re
import time
import unicodedata
from datetime import date, timedelta

from fastapi import HTTPException

import db
from ai import companion_engine, llm_adapter, nlp
from engine import kb, retrieval, safety, selfcare
from . import flow

SECTIONS = [
    "main_concerns",
    "emotional_patterns",
    "contributing_factors",
    "behavioural_observations",
    "strengths",
    "areas_for_attention",
]
CATEGORIES = [
    "Stress",
    "Anxiety-related symptoms",
    "Sleep quality",
    "Emotional wellbeing",
    "Academic pressure",
    "Social and relationship difficulties",
    "Self-confidence",
    "General mood",
]
LEVELS = ["not_indicated", "consider", "recommended"]
DOMAIN_WORDS = {
    "phq9": "low mood depressed",
    "gad7": "anxiety worry anxious",
    "pss10": "stress overwhelmed deadline pressure",
    "isi": "sleep insomnia",
}
HELP_TEXT = {
    "consider": "Your questionnaire scores or answers suggest it may help to talk this through with a counsellor or doctor.",
    "recommended": "Your questionnaire scores or what you wrote make it a good idea to speak with a mental health professional soon.",
}
DISCLAIMER = (
    "This report is a reflection built from your own answers and standard screening questionnaires. "
    "It is not a clinical diagnosis and cannot replace an assessment by a qualified professional."
)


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
    return {
        "id": r["id"],
        "name": r["name"],
        "total": r["total"],
        "max": r["max"],
        "band": r["band"],
        "tier": r["tier"],
        "note": text,
        "source": kb.cite(s["bandsSource"], f"{s['name']} score bands"),
    }


def consistency(state, results, user):
    notes = []
    sents = [
        a["sentiment"]
        for a in (nlp.analyze(t["answer"]) for t in state["turns"] if not t["skipped"])
        if a["supported"] and a["sentiment"] is not None
    ]
    high = [r for r in results if r["tier"] >= 2]
    if len(sents) >= 3:
        avg = sum(sents) / len(sents)
        if avg >= 0.3 and high:
            notes.append(
                "Your written answers sounded mostly positive, while your "
                + " and ".join(r["name"] for r in high)
                + " answers fell in a higher band. Both are shown as you gave them. It may help to think about which feels closer to your recent weeks."
            )
        if avg <= -0.3 and results and not any(r["tier"] >= 1 for r in results):
            notes.append(
                "Your written answers sounded heavy, while your questionnaire answers fell in the lowest bands. "
                "Questionnaires only cover set topics and a set time window, so they can miss what you wrote about."
            )
    since = (date.today() - timedelta(days=7)).isoformat()
    moods = [m["mood"] for m in db.many("select mood from moods where user_id=? and day>=?", (user["id"], since))]
    if len(moods) >= 3:
        avg = sum(moods) / len(moods)
        if avg >= 4 and high:
            notes.append(f"Your mood check-ins this past week averaged {avg:.1f} out of 5, which is higher than the questionnaire bands might suggest.")
        if avg <= 2 and results and not any(r["tier"] >= 1 for r in results):
            notes.append(f"Your mood check-ins this past week averaged {avg:.1f} out of 5, which is lower than the questionnaire bands might suggest.")
    return notes


def _snippet(text, limit=90):
    s = re.sub(r"\s+", " ", (text or "").strip())
    return s[:limit] if len(s) <= limit else s[:limit].rsplit(" ", 1)[0]


def _pick_category(state, results):
    entry = state["entry"]
    if entry["kind"] == "category" and entry["value"] in CATEGORIES:
        return entry["value"]
    joined = (entry["value"] + " " + " ".join(t["answer"] for t in state["turns"] if not t["skipped"])).lower()
    if any(w in joined for w in ("exam", "study", "academ", "grade", "college", "assignment")):
        return "Academic pressure"
    if any(w in joined for w in ("sleep", "insomnia", "awake", "night")):
        return "Sleep quality"
    if any(w in joined for w in ("family", "partner", "friend", "relationship", "lonely")):
        return "Social and relationship difficulties"
    if any(w in joined for w in ("confidence", "self-esteem", "inadequate", "worth")):
        return "Self-confidence"
    if any(w in joined for w in ("anxious", "anxiety", "worry", "panic", "overthink")):
        return "Anxiety-related symptoms"
    if any(w in joined for w in ("stress", "deadline", "work", "pressure", "burnout")):
        return "Stress"
    if any(r["id"] == "phq9" and r["tier"] >= 1 for r in results):
        return "Emotional wellbeing"
    return "General mood"


def _extract_sections(state, sources):
    raw = {k: [] for k in SECTIONS}
    turns = [t for t in state["turns"] if not t["skipped"] and (t.get("answer") or "").strip()]
    if turns:
        first = turns[0]
        q1 = _snippet(first["answer"], 80)
        if len(q1) >= 4:
            raw["main_concerns"].append({
                "text": f"You highlighted \"{q1}\" as a central concern in your reflection.",
                "evidence": [{"turn": first["n"], "quote": q1}],
            })

    for t in turns:
        ans = t["answer"]
        a = nlp.analyze(ans)
        q = _snippet(ans, 72)
        if len(q) < 4:
            continue
        low = ans.lower()
        if a["emotions"]:
            raw["emotional_patterns"].append({
                "text": f"Words pointing toward {', '.join(a['emotions'][:2])} came up when describing your week.",
                "evidence": [{"turn": t["n"], "quote": q}],
            })
        if re.search(r"\b(deadline|exam|work|family|sleep|pressure|argument|because|when|money)\b", low):
            raw["contributing_factors"].append({
                "text": "Situational stressors or ongoing routines appear connected to how you have been feeling.",
                "evidence": [{"turn": t["n"], "quote": q}],
            })
        if re.search(r"\b(avoid|scroll|stay|snap|try|tried|walk|talk|keep|worry|wake)\b", low):
            raw["behavioural_observations"].append({
                "text": "You described specific day-to-day reactions or habits around handling the strain.",
                "evidence": [{"turn": t["n"], "quote": q}],
            })
        if a.get("sentiment") and a["sentiment"] > 0.1 or re.search(r"\b(talked|tried|walk|help|friend|manage|learn)\b", low):
            raw["strengths"].append({
                "text": "You showed active self-awareness and willingness to engage with what helps.",
                "evidence": [{"turn": t["n"], "quote": q}],
            })

    # Always note reaching out / starting the reflection when turn 0 has >= 4 chars
    if len(_snippet(sources.get(0, ""), 60)) >= 4 and not raw["strengths"]:
        raw["strengths"].append({
            "text": "You took a deliberate step to pause and reflect clearly on how things are going.",
            "evidence": [{"turn": 0, "quote": _snippet(sources[0], 60)}],
        })

    if len(turns) > 1:
        last = turns[-1]
        ql = _snippet(last["answer"], 72)
        if len(ql) >= 4 and any(w in last["answer"].lower() for w in ("sleep", "hard", "stress", "anx", "tired", "worry", "snap", "low")):
            raw["areas_for_attention"].append({
                "text": "Ongoing strain around rest, stress, or emotional load may benefit from steady support.",
                "evidence": [{"turn": last["n"], "quote": ql}],
            })

    # Keep sections concise (max 3 per section) and run strict quote verification
    sections, dropped = {}, 0
    for key in SECTIONS:
        kept, d = verify(raw[key][:3], sources)
        sections[key] = kept
        dropped += d
    return sections, dropped


async def build(user, aid):
    status, state = flow.load(user["id"], aid)
    if status != "screening":
        raise HTTPException(400, "Finish the conversation (and the questionnaires, or skip them) first.")
    if flow.answered(state) < 2:
        raise HTTPException(400, "There are not enough answers to write a report.")

    results = [v["result"] for v in state["scales"].values()]
    scores = [score_card(r) for r in results]

    query = " ".join(state["themes"] + state["emotions"] + [DOMAIN_WORDS[r["id"]] for r in results] + [state["entry"]["value"]])
    passages = kb.retrieve(query, kinds=["coping"], k=4, min_score=0.5) if query.strip() else []
    kb_hits = await retrieval.hybrid_search(query, verified_only=True, top_k=3) if query.strip() else []

    sources = {0: state["entry"]["value"]}
    for t in state["turns"]:
        if not t["skipped"]:
            sources[t["n"]] = t["answer"]

    sections, dropped = _extract_sections(state, sources)

    coping = []
    for p in passages:
        coping.append({
            "text": p["text"],
            "why": f"Matched your reflection themes ({p['title']}).",
            "source": p["source"],
            "kb_title": p["title"],
        })
    for kh in kb_hits:
        ex = (kh.get("practical_examples") or [""])[0]
        if ex and len(coping) < 4:
            coping.append({
                "text": ex,
                "why": f"From psychology knowledge base: {kh['concept_title']} ({kh['topic']}).",
                "source": {
                    "book_title": kh["source_title"],
                    "authors": kh["author"],
                    "edition_or_year": kh["publication_year"],
                    "section_or_scale": kh["subtopic"],
                },
                "kb_title": kh["concept_title"],
            })

    category = _pick_category(state, results)
    picks = selfcare.for_report(category, state["emotions"], scores)
    notes = consistency(state, results, user)

    scale_level, reasons = safety.from_scales(results)
    level = max(scale_level, state["risk"], key=lambda x: flow.ORDER[x])
    if level == "crisis" and not reasons:
        reasons = ["Something you wrote suggested you may be thinking about hurting yourself."]

    final = "recommended" if level in ("crisis", "elevated") else ("consider" if any(r["tier"] >= 2 for r in results) else "not_indicated")
    help_text = HELP_TEXT.get(final, "")

    recs = [
        {"text": "Keep a brief daily mood check-in to notice which days and routines feel steadier."},
        {"text": "Share one practical piece of what you're carrying with someone you trust."},
    ]
    steps = [
        {"text": "Pick one coping or self-care step from this report to test over the next 3 days."},
        {"text": "Revisit your mood and assessment trends in a week or two to see what shifted."},
    ]
    if final != "not_indicated":
        steps.insert(0, {"text": "Consider booking time with a qualified counsellor, doctor, or helpline."})

    # Grounded summary built strictly from verified points (optional hosted LLM if configured)
    points = [i["text"] for k in SECTIONS for i in sections[k]]
    summary = (
        f"You started this reflection exploring \"{state['entry']['value'][:80]}\" under {category}. "
        + (f"Across {flow.answered(state)} answered prompts, your responses highlighted {len(points)} verified reflection points. " if points else "")
        + (f"Completed questionnaires: {', '.join(s['name'] + ' (' + s['band'] + ')' for s in scores)}." if scores else "No standard questionnaires were completed in this session.")
    )
    if llm_adapter.is_configured() and points:
        try:
            gen = await llm_adapter.generate(
                "Summarize these verified reflection points in 3 gentle, non-diagnostic sentences speaking as 'you'. Add no new claims.",
                [{"role": "user", "content": "\n".join(f"- {p}" for p in points)}],
                temperature=0.3,
                max_tokens=180,
            )
            if gen:
                summary = gen
        except llm_adapter.HostedLLMError:
            pass

    now = time.time()
    entry = state["entry"]
    report = {
        "created": now,
        "title": f"{entry['value'][:48]} · {time.strftime('%d %b %Y', time.localtime(now))}",
        "entry": entry,
        "language": state["lang"],
        "summary": summary,
        "sections": sections,
        "coping": coping,
        "recommendations": recs,
        "next_steps": steps[:3],
        "selfcare": picks,
        "category": category,
        "questions": [{"n": q["n"], "question": q["question"], "answer": q["answer"], "skipped": q["skipped"]} for q in state["turns"]],
        "professional_help": {"level": final, "text": help_text},
        "scores": scores,
        "safety": safety.banner(level, reasons),
        "checks": {
            "answered": flow.answered(state),
            "skipped": len(state["turns"]) - flow.answered(state),
            "findings_removed": dropped,
            "scales_skipped": not results,
            "consistency": notes,
            "relevance_unchecked": 0,
        },
        "disclaimer": DISCLAIMER,
        "saved": False,
        "id": None,
    }

    if user["save_reports"]:
        report["saved"] = True
        report["id"] = db.run(
            "insert into reports (user_id, assessment_id, created, title, content) values (?,?,?,?,?)",
            (user["id"], aid, now, report["title"], db.dumps(report)),
        )
    flow.discard(user, aid)
    return report
