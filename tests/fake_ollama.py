"""Stand-in for Ollama, used by tests and the browser walkthrough only.
It does not understand anything. It returns fixed shapes so the plumbing can be checked.
Real answer quality can only be judged with a real model."""
import json
import re

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, StreamingResponse

fake = FastAPI()
CALLS = []


@fake.get("/api/tags")
def tags():
    return {"models": [{"name": "gemma3:4b"}]}


def _task(msgs):
    sys = next((m["content"] for m in msgs if m["role"] == "system"), "")
    m = re.match(r"TASK: (\w+)", sys)
    return (m.group(1) if m else "companion"), sys


def _answers(text):
    return re.findall(r"^A(\d+): (.*)$", text, flags=re.M)


STEMS = [
    "You mentioned “{last}”. How often does that happen in a week?",
    "When {last} comes up, what do you usually do about it?",
    "Who around you knows how this has been going?",
    "How has your sleep been since this started?",
    "What tends to set off the heaviest moments?",
    "Looking back, what has helped even a little?",
    "How is this affecting your studies or work lately?",
    "What would a slightly better week look like for you?",
]


def reply(task, msgs):
    user = msgs[-1]["content"]
    if task == "companion":
        return f"I hear you. You said: “{user[:60]}”. What feels heaviest about it right now?"
    if task == "risk_check":
        return json.dumps({"level": "elevated" if "hopeless" in user.lower() else "none"})
    if task == "next_question":
        ans = [a for a in _answers(user) if a[1] != "(skipped)"]
        n = len(ans)
        last = ans[-1][1] if ans else "what you shared"
        cov = min(1.0, 0.2 * n)
        kind = "choice" if n % 2 == 1 else "open"
        return json.dumps({
            "understanding": f"They said: {last[:40]}",
            "emotions": ["stressed"], "themes": ["deadline", "sleep"] if n else ["stress"],
            "coverage": {k: cov for k in ("what", "when", "impact", "triggers", "coping", "support")},
            "risk": "crisis" if "marker-crisis" in last else "none",
            "enough": n >= 5,
            "next": {"question": STEMS[n % len(STEMS)].format(last=last[:30]) + f" (about “{last[:30]}”)",
                     "type": kind, "options": ["Rarely", "Sometimes", "Often", "Almost daily"] if kind == "choice" else []},
        })
    if task == "suggest_instruments":
        return json.dumps({"instruments": [{"id": "gad7", "reason": "You described worry."}, {"id": "nonsense", "reason": "x"}]})
    if task == "report_items":
        ans = _answers(user)
        real = [a for a in ans if a[1] != "(skipped)"]
        kb = re.findall(r"^\[(\w+)\]", user, flags=re.M)
        items = lambda: [
            {"text": "Deadlines weigh on you.", "evidence": [{"turn": int(real[0][0]), "quote": real[0][1][:20]}]},
            {"text": "Made up claim.", "evidence": [{"turn": 1, "quote": "this phrase was never said by anyone"}]},
        ]
        return json.dumps({
            "main_concerns": items(), "emotional_patterns": [], "contributing_factors": items()[:1],
            "behavioural_observations": [], "strengths": [{"text": "You reached out.", "evidence": [{"turn": 0, "quote": re.search(r"START \(\w+\): (.{1,8})", user).group(1)}]}],
            "coping_strategies": [{"text": "Try a short breathing pause.", "why": "You mentioned pressure.", "kb_id": kb[0] if kb else None},
                                  {"text": "Invented source step.", "why": "x", "kb_id": "not_in_reference"}],
            "areas_for_attention": [{"text": "Sleep seems affected.", "evidence": [{"turn": int(real[0][0]), "quote": real[0][1][:12]}]}],
            "category": "Stress", "next_steps": [{"text": "Talk to someone you trust."}],
            "wellbeing_recommendations": [{"text": "Keep a steady wake-up time."}],
            "professional_help": {"level": "not_indicated", "text": "No need right now."},
        })
    if task == "journal_analysis":
        es = re.findall(r"^E(\d+): \(.*?\) (.*)$", user, flags=re.M)
        n, txt = es[0]
        return json.dumps({"summary": "The entries are mostly about work.",
                           "themes": [{"text": "Work pressure", "entry": int(n), "quote": txt[:12]}, {"text": "Invented", "entry": 1, "quote": "never written anywhere"}],
                           "patterns": [], "questions": ["What would help most this week?"]})
    if task == "report_summary":
        return json.dumps({"summary": "A short overview of the verified points."})
    return "{}"


@fake.post("/api/chat")
async def chat(request: Request):
    body = await request.json()
    task, _ = _task(body["messages"])
    CALLS.append(task)
    text = reply(task, body["messages"])
    if body.get("stream"):
        def gen():
            words = text.split(" ")
            for i, w in enumerate(words):
                yield json.dumps({"message": {"content": w + (" " if i < len(words) - 1 else "")}, "done": False}) + "\n"
            yield json.dumps({"message": {"content": ""}, "done": True}) + "\n"
        return StreamingResponse(gen(), media_type="application/x-ndjson")
    return JSONResponse({"message": {"content": text}, "done": True})
