import json
import re
import time
from datetime import date, timedelta
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

import db
from auth import current_user

router = APIRouter(prefix="/api")
DAY = re.compile(r"^\d{4}-\d{2}-\d{2}$")


class MoodIn(BaseModel):
    day: str
    mood: int = Field(ge=1, le=5)
    energy: Optional[int] = Field(default=None, ge=1, le=5)
    sleep: Optional[int] = Field(default=None, ge=1, le=5)
    tags: List[str] = Field(default_factory=list, max_length=8)
    note: str = Field(default="", max_length=500)


class JournalIn(BaseModel):
    title: str = Field(default="", max_length=120)
    body: str = Field(min_length=1, max_length=20000)
    mood: Optional[int] = Field(default=None, ge=1, le=5)


@router.get("/mood")
def moods(days: int = 90, u=Depends(current_user)):
    since = (date.today() - timedelta(days=min(days, 400))).isoformat()
    rows = db.many("select day, mood, energy, sleep, tags, note from moods where user_id=? and day>=? order by day", (u["id"], since))
    for r in rows:
        r["tags"] = [t for t in r["tags"].split(",") if t]
    return rows


@router.put("/mood")
def put_mood(p: MoodIn, u=Depends(current_user)):
    if not DAY.match(p.day):
        raise HTTPException(400, "Bad date.")
    tags = ",".join(t.strip().replace(",", " ")[:24] for t in p.tags if t.strip())
    db.run(
        "insert into moods (user_id, day, mood, energy, sleep, tags, note) values (?,?,?,?,?,?,?) "
        "on conflict(user_id, day) do update set mood=excluded.mood, energy=excluded.energy, sleep=excluded.sleep, tags=excluded.tags, note=excluded.note",
        (u["id"], p.day, p.mood, p.energy, p.sleep, tags, p.note.strip()),
    )
    return {"ok": True}


@router.delete("/mood/{day}")
def del_mood(day: str, u=Depends(current_user)):
    db.run("delete from moods where user_id=? and day=?", (u["id"], day))
    return {"ok": True}


@router.get("/journal")
def journal(u=Depends(current_user)):
    rows = db.many("select id, created, title, mood, substr(body,1,140) as preview from journal where user_id=? order by created desc", (u["id"],))
    return rows


@router.get("/journal/{jid}")
def journal_one(jid: int, u=Depends(current_user)):
    row = db.one("select * from journal where id=? and user_id=?", (jid, u["id"]))
    if not row:
        raise HTTPException(404, "Entry not found.")
    return row


@router.post("/journal")
def journal_new(p: JournalIn, u=Depends(current_user)):
    now = time.time()
    jid = db.run("insert into journal (user_id, created, updated, title, body, mood) values (?,?,?,?,?,?)",
                 (u["id"], now, now, p.title.strip(), p.body, p.mood))
    return {"id": jid}


@router.put("/journal/{jid}")
def journal_edit(jid: int, p: JournalIn, u=Depends(current_user)):
    db.run("update journal set title=?, body=?, mood=?, updated=? where id=? and user_id=?",
           (p.title.strip(), p.body, p.mood, time.time(), jid, u["id"]))
    return {"ok": True}


@router.delete("/journal/{jid}")
def journal_del(jid: int, u=Depends(current_user)):
    db.run("delete from journal where id=? and user_id=?", (jid, u["id"]))
    return {"ok": True}


@router.get("/progress")
def progress(u=Depends(current_user)):
    uid = u["id"]
    today = date.today()
    since = (today - timedelta(days=29)).isoformat()
    m = db.many("select day, mood from moods where user_id=? and day>=? order by day", (uid, since))
    week = [r["mood"] for r in m if r["day"] >= (today - timedelta(days=6)).isoformat()]
    days = {r["day"] for r in db.many("select day from moods where user_id=?", (uid,))}
    streak, d = 0, today
    if d.isoformat() not in days:
        d -= timedelta(days=1)
    while d.isoformat() in days:
        streak += 1
        d -= timedelta(days=1)
    n = lambda sql: db.one(sql, (uid,))["n"]
    return {
        "mood_series": m,
        "avg_7d": round(sum(week) / len(week), 1) if week else None,
        "checkin_streak": streak,
        "checkins_30d": len(m),
        "journal_entries": n("select count(*) n from journal where user_id=?"),
        "reports": n("select count(*) n from reports where user_id=?"),
        "chats": n("select count(*) n from threads where user_id=?"),
        "in_progress": n("select count(*) n from assessments where user_id=?"),
    }
