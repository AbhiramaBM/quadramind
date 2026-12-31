import json
import time
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta
import re
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

import db
import ratelimit
from ai import lang as L, ollama, prompts
from assess import report as report_mod
from auth import current_user

router = APIRouter(prefix="/api")
DAY = re.compile(r"^\d{4}-\d{2}-\d{2}$")
MOOD_TAGS = ["work", "study", "family", "friends", "health", "sleep", "money", "alone", "tired", "calm"]
EMOTION_TAGS = ["sad", "anxious", "stressed", "angry", "lonely", "tired", "calm", "hopeful", "happy", "grateful", "confused", "proud"]
WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]


class MoodIn(BaseModel):
    day: str
    mood: int = Field(ge=1, le=5)
    intensity: Optional[int] = Field(default=None, ge=1, le=5)
    energy: Optional[int] = Field(default=None, ge=1, le=5)
    sleep: Optional[int] = Field(default=None, ge=1, le=5)
    tags: List[str] = Field(default_factory=list, max_length=8)
    note: str = Field(default="", max_length=500)


class JournalIn(BaseModel):
    title: str = Field(default="", max_length=120)
    body: str = Field(min_length=1, max_length=20000)
    mood: Optional[int] = Field(default=None, ge=1, le=5)
    tags: List[str] = Field(default_factory=list, max_length=6)
    private: bool = False


class AnalyzeIn(BaseModel):
    days: int = Field(default=30, ge=1, le=365)
    ids: List[int] = Field(default_factory=list, max_length=15)


def _valid_day(d):
    if not DAY.match(d):
        raise HTTPException(400, "Bad date.")
    try:
        date.fromisoformat(d)
    except ValueError:
        raise HTTPException(400, "Bad date.")


def _clean_tags(tags, allowed):
    out = []
    for t in tags:
        t = t.strip().lower().replace(",", " ")[:24]
        if t and t in allowed and t not in out:
            out.append(t)
    return out


# ---------------- mood ----------------

@router.get("/mood")
def moods(days: int = Query(90, ge=1, le=800), u=Depends(current_user)):
    since = (date.today() - timedelta(days=days)).isoformat()
    rows = db.many("select day, mood, intensity, energy, sleep, tags, note from moods where user_id=? and day>=? order by day", (u["id"], since))
    for r in rows:
        r["tags"] = [t for t in r["tags"].split(",") if t]
    return rows


@router.put("/mood")
def put_mood(p: MoodIn, u=Depends(current_user)):
    _valid_day(p.day)
    if p.day > date.today().isoformat():
        raise HTTPException(400, "You can only check in for today or a past day.")
    tags = ",".join(_clean_tags(p.tags, MOOD_TAGS))
    db.run(
        "insert into moods (user_id, day, mood, intensity, energy, sleep, tags, note) values (?,?,?,?,?,?,?,?) "
        "on conflict(user_id, day) do update set mood=excluded.mood, intensity=excluded.intensity, energy=excluded.energy, "
        "sleep=excluded.sleep, tags=excluded.tags, note=excluded.note",
        (u["id"], p.day, p.mood, p.intensity, p.energy, p.sleep, tags, p.note.strip()),
    )
    return {"ok": True}


@router.delete("/mood/{day}")
def del_mood(day: str, u=Depends(current_user)):
    _valid_day(day)
    db.run("delete from moods where user_id=? and day=?", (u["id"], day))
    return {"ok": True}


def _trend(rows):
    """Average of the last 7 days against the 7 before. Only when both halves have at least 3 check-ins."""
    t = date.today()
    cut1, cut2 = (t - timedelta(days=6)).isoformat(), (t - timedelta(days=13)).isoformat()
    a = [r["mood"] for r in rows if r["day"] >= cut1]
    b = [r["mood"] for r in rows if cut2 <= r["day"] < cut1]
    if len(a) >= 3 and len(b) >= 3:
        return {"this_week": round(sum(a) / len(a), 1), "last_week": round(sum(b) / len(b), 1), "n_this": len(a), "n_last": len(b)}
    return None


def _mood_stats(rows):
    dist = Counter(r["mood"] for r in rows)
    by_day = defaultdict(list)
    tags = defaultdict(list)
    for r in rows:
        by_day[date.fromisoformat(r["day"]).weekday()].append(r["mood"])
        for tg in r["tags"]:
            tags[tg].append(r["mood"])
    overall = sum(r["mood"] for r in rows) / len(rows) if rows else None
    return {
        "count": len(rows),
        "average": round(overall, 2) if overall else None,
        "distribution": [{"mood": m, "count": dist.get(m, 0)} for m in range(1, 6)],
        "weekday": [{"day": WEEKDAYS[i], "avg": round(sum(v) / len(v), 2), "n": len(v)} for i, v in sorted(by_day.items()) if len(v) >= 2],
        "tags": sorted([{"tag": k, "n": len(v), "avg": round(sum(v) / len(v), 2)} for k, v in tags.items() if len(v) >= 3], key=lambda x: x["avg"]),
        "trend": _trend(rows),
    }


@router.get("/mood/insights")
def mood_insights(u=Depends(current_user)):
    rows = moods(90, u)
    s = _mood_stats(rows)
    s["enough_data"] = len(rows) >= 7
    s["needed"] = 7
    return s


# ---------------- journal ----------------

def _journal_row(r, full=False):
    out = {"id": r["id"], "created": r["created"], "updated": r["updated"], "title": r["title"], "mood": r["mood"],
           "tags": [t for t in r["tags"].split(",") if t], "private": bool(r["private"])}
    if full:
        out["body"] = r["body"]
    else:
        out["preview"] = "" if r["private"] else r["body"][:140]
    return out


@router.get("/journal")
def journal(q: str = "", tag: str = "", start: str = "", end: str = "", limit: int = Query(20, ge=1, le=100), offset: int = Query(0, ge=0), u=Depends(current_user)):
    sql, args = "select * from journal where user_id=?", [u["id"]]
    q = q.strip()[:80]
    if q:
        like = "%" + q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"
        sql += " and (title like ? escape '\\' or body like ? escape '\\')"
        args += [like, like]
    if tag:
        sql += " and (',' || tags || ',') like ?"
        args.append(f"%,{tag.strip().lower()[:24]},%")
    for val, op, bound in ((start, ">=", 0), (end, "<", 86400)):
        if val:
            _valid_day(val)
            ts = datetime.strptime(val, "%Y-%m-%d").timestamp() + bound
            sql += f" and created {op} ?"
            args.append(ts)
    total = db.one(sql.replace("select *", "select count(*) n", 1), args)["n"]
    rows = db.many(sql + " order by created desc limit ? offset ?", args + [limit, offset])
    return {"total": total, "items": [_journal_row(r) for r in rows]}


@router.get("/journal/{jid}")
def journal_one(jid: int, u=Depends(current_user)):
    row = db.one("select * from journal where id=? and user_id=?", (jid, u["id"]))
    if not row:
        raise HTTPException(404, "Entry not found.")
    return _journal_row(row, full=True)


@router.post("/journal")
def journal_new(p: JournalIn, u=Depends(current_user)):
    now = time.time()
    jid = db.run("insert into journal (user_id, created, updated, title, body, mood, tags, private) values (?,?,?,?,?,?,?,?)",
                 (u["id"], now, now, p.title.strip(), p.body, p.mood, ",".join(_clean_tags(p.tags, EMOTION_TAGS)), int(p.private)))
    return {"id": jid}


@router.put("/journal/{jid}")
def journal_edit(jid: int, p: JournalIn, u=Depends(current_user)):
    if not db.one("select id from journal where id=? and user_id=?", (jid, u["id"])):
        raise HTTPException(404, "Entry not found.")
    db.run("update journal set title=?, body=?, mood=?, tags=?, private=?, updated=? where id=? and user_id=?",
           (p.title.strip(), p.body, p.mood, ",".join(_clean_tags(p.tags, EMOTION_TAGS)), int(p.private), time.time(), jid, u["id"]))
    return {"ok": True}


@router.delete("/journal/{jid}")
def journal_del(jid: int, u=Depends(current_user)):
    db.run("delete from journal where id=? and user_id=?", (jid, u["id"]))
    return {"ok": True}


@router.post("/journal/analyze")
async def journal_analyze(p: AnalyzeIn, u=Depends(current_user)):
    """Runs only when the person asks. Private entries are never included."""
    ratelimit.check("journal_ai", u["id"])
    if p.ids:
        marks = ",".join("?" * len(p.ids))
        rows = db.many(f"select * from journal where user_id=? and private=0 and id in ({marks}) order by created", [u["id"], *p.ids])
    else:
        rows = db.many("select * from journal where user_id=? and private=0 and created>? order by created desc limit 15",
                       (u["id"], time.time() - p.days * 86400))
        rows.reverse()
    if len(rows) < 2:
        raise HTTPException(400, "Write at least two non-private entries in this period first, so there is something to look across.")
    entries = [{"date": datetime.fromtimestamp(r["created"]).strftime("%d %b"), "text": (r["title"] + ". " if r["title"] else "") + r["body"][:1500]} for r in rows]
    joined = " ".join(e["text"] for e in entries)
    lang = L.resolve(joined, u["language"])
    lang_name = lang["name"] if lang["script"] == "native" else "the same language and style the entries are written in"
    raw = await ollama.chat_json(prompts.journal_messages(entries, lang_name), temperature=0.3)
    sources = {i: e["text"] for i, e in enumerate(entries, 1)}

    def checked(items):
        kept, dropped = [], 0
        for it in items if isinstance(items, list) else []:
            try:
                n = int(it.get("entry"))
                ok = n in sources and str(it.get("text", "")).strip() and report_mod._quote_ok(str(it.get("quote", "")), sources[n])
            except (TypeError, ValueError, AttributeError):
                ok = False
            if ok:
                kept.append({"text": str(it["text"]).strip(), "quote": str(it["quote"]).strip(), "date": entries[n - 1]["date"]})
            else:
                dropped += 1
        return kept, dropped

    themes, d1 = checked(raw.get("themes"))
    pats, d2 = checked(raw.get("patterns"))
    qs = [str(q).strip() for q in (raw.get("questions") or []) if str(q).strip()][:4]
    return {"entries_used": len(rows), "summary": str(raw.get("summary", "")).strip(), "themes": themes, "patterns": pats,
            "questions": qs, "removed": d1 + d2,
            "note": "Written by the local AI from your entries. Themes and patterns are only shown when it could quote your own words."}


# ---------------- overview data ----------------

def _week_buckets(weeks=8):
    start = date.today() - timedelta(days=date.today().weekday())  # this Monday
    return [start - timedelta(weeks=i) for i in range(weeks - 1, -1, -1)]


@router.get("/analytics")
def analytics(days: int = Query(30, ge=7, le=365), u=Depends(current_user)):
    uid = u["id"]
    rows = moods(days, u)
    stats = _mood_stats(rows)
    buckets = _week_buckets()
    first = datetime.combine(buckets[0], datetime.min.time()).timestamp()

    def weekly(sql, args, col):
        counts = Counter()
        for r in db.many(sql, args):
            ts = r[col]
            d = date.fromtimestamp(ts) if isinstance(ts, (int, float)) else date.fromisoformat(ts)
            counts[d - timedelta(days=d.weekday())] += 1
        return [counts.get(b, 0) for b in buckets]

    activity = {
        "weeks": [b.strftime("%d %b") for b in buckets],
        "checkins": weekly("select day from moods where user_id=? and day>=?", (uid, buckets[0].isoformat()), "day"),
        "journal": weekly("select created from journal where user_id=? and created>=?", (uid, first), "created"),
        "chat_messages": weekly("select m.created from messages m join threads t on t.id=m.thread_id where t.user_id=? and m.role='user' and m.created>=?", (uid, first), "created"),
        "selfcare": weekly("select done_at from selfcare_log where user_id=? and done_at>=?", (uid, first), "done_at"),
        "assessments": weekly("select created from reports where user_id=? and created>=?", (uid, first), "created"),
    }
    chat = db.many("select m.emotion, m.sentiment, m.created from messages m join threads t on t.id=m.thread_id where t.user_id=? and m.role='user' and m.created>? limit 800",
                   (uid, time.time() - days * 86400))
    from ai import nlp
    totals = {
        "checkins": db.one("select count(*) n from moods where user_id=?", (uid,))["n"],
        "journal": db.one("select count(*) n from journal where user_id=?", (uid,))["n"],
        "reports": db.one("select count(*) n from reports where user_id=?", (uid,))["n"],
        "chats": db.one("select count(*) n from threads where user_id=?", (uid,))["n"],
        "selfcare": db.one("select count(*) n from selfcare_log where user_id=?", (uid,))["n"],
    }
    return {"days": days, "mood": rows, "stats": stats, "activity": activity, "chat_emotions": nlp.patterns(chat), "totals": totals,
            "note": "Every number comes from your own entries. Small numbers of check-ins can mislead, so patterns only appear once there is enough data."}


@router.get("/dashboard")
def dashboard(u=Depends(current_user)):
    uid = u["id"]
    today = date.today()
    wk = (today - timedelta(days=6)).isoformat()
    week = moods(7, u)
    today_row = next((r for r in week if r["day"] == today.isoformat()), None)
    recent_j = db.many("select * from journal where user_id=? order by created desc limit 4", (uid,))
    since = time.time() - 7 * 86400
    n = lambda sql, *a: db.one(sql, (uid, *a))["n"]
    days = {r["day"] for r in db.many("select day from moods where user_id=?", (uid,))}
    streak, d = 0, today
    if d.isoformat() not in days:
        d -= timedelta(days=1)
    while d.isoformat() in days:
        streak += 1
        d -= timedelta(days=1)
    return {
        "today": today_row,
        "week": week,
        "trend": _trend(moods(14, u)),
        "streak": streak,
        "journal": [_journal_row(r) for r in recent_j],
        "reports": [{"id": r["id"], "title": r["title"], "created": r["created"]} for r in db.many("select id, title, created from reports where user_id=? order by created desc limit 3", (uid,))],
        "in_progress": n("select count(*) n from assessments where user_id=?"),
        "chats": db.many("select id, title, updated, mode from threads where user_id=? order by updated desc limit 4", (uid,)),
        "this_week": {
            "checkins": len([r for r in week if r["day"] >= wk]),
            "journal": n("select count(*) n from journal where user_id=? and created>?", since),
            "chat_messages": n("select count(*) n from messages m join threads t on t.id=m.thread_id where t.user_id=? and m.role='user' and m.created>?", since),
            "selfcare": n("select count(*) n from selfcare_log where user_id=? and done_at>?", since),
        },
        "reminder_time": u["reminder_time"],
    }


@router.get("/progress")
def progress(u=Depends(current_user)):
    d = dashboard(u)
    return {"checkin_streak": d["streak"], "reports": len(d["reports"]), "in_progress": d["in_progress"]}
