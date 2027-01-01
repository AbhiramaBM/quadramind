import json
import re
import time
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

import auth
import db
from ai import lang as L
from auth import current_user
from engine import selfcare

router = APIRouter(prefix="/api/account")


class ProfileIn(BaseModel):
    name: Optional[str] = Field(default=None, max_length=60)
    language: Optional[str] = None
    save_chats: Optional[bool] = None
    save_reports: Optional[bool] = None
    read_aloud: Optional[bool] = None
    interests: Optional[List[str]] = None
    reminder_time: Optional[str] = None
    voice_rate: Optional[float] = Field(default=None, ge=0.5, le=1.6)
    voice_name: Optional[str] = Field(default=None, max_length=120)


class PasswordIn(BaseModel):
    current: str
    new: str = Field(min_length=8, max_length=200)


class DeleteIn(BaseModel):
    password: str


@router.get("")
def get(u=Depends(current_user)):
    return auth.public(u)


@router.get("/profile")
def profile(u=Depends(current_user)):
    uid = u["id"]
    counts = {
        "checkins": db.one("select count(*) n from moods where user_id=?", (uid,))["n"],
        "journal": db.one("select count(*) n from journal where user_id=?", (uid,))["n"],
        "chats": db.one("select count(*) n from threads where user_id=?", (uid,))["n"],
        "messages": db.one("select count(*) n from messages m join threads t on t.id=m.thread_id where t.user_id=? and m.role='user'", (uid,))["n"],
        "reports": db.one("select count(*) n from reports where user_id=?", (uid,))["n"],
        "selfcare": db.one("select count(*) n from selfcare_log where user_id=?", (uid,))["n"],
    }
    return {"user": auth.public(u), "member_since": u["created"], "stats": counts}


@router.put("")
def update(p: ProfileIn, u=Depends(current_user)):
    fields, vals = [], []
    if p.name is not None:
        fields.append("name=?"); vals.append(p.name.strip())
    if p.language is not None:
        if p.language != "auto" and p.language not in L.CHOICES:
            raise HTTPException(400, "That language is not on the list.")
        fields.append("language=?"); vals.append(p.language)
    for k in ("save_chats", "save_reports", "read_aloud"):
        v = getattr(p, k)
        if v is not None:
            fields.append(f"{k}=?"); vals.append(int(v))
    if p.interests is not None:
        fields.append("interests=?"); vals.append(",".join(x for x in p.interests if x in selfcare.CATEGORIES))
    if p.reminder_time is not None:
        if p.reminder_time and not re.fullmatch(r"([01]\d|2[0-3]):[0-5]\d", p.reminder_time):
            raise HTTPException(400, "Reminder time should look like 20:30.")
        fields.append("reminder_time=?"); vals.append(p.reminder_time)
    if p.voice_rate is not None:
        fields.append("voice_rate=?"); vals.append(p.voice_rate)
    if p.voice_name is not None:
        fields.append("voice_name=?"); vals.append(p.voice_name)
    if fields:
        db.run(f"update users set {', '.join(fields)} where id=?", (*vals, u["id"]))
    return auth.public(db.one("select * from users where id=?", (u["id"],)))


@router.post("/password")
def password(p: PasswordIn, u=Depends(current_user)):
    if not auth.check_pw(p.current, u["pw_hash"]):
        raise HTTPException(400, "Your current password is not right.")
    db.run("update users set pw_hash=? where id=?", (auth.hash_pw(p.new), u["id"]))
    return {"ok": True}


@router.get("/export")
def export(u=Depends(current_user)):
    uid = u["id"]
    threads = db.many("select * from threads where user_id=?", (uid,))
    for t in threads:
        t["messages"] = db.many("select role, content, created from messages where thread_id=? order by id", (t["id"],))
    data = {
        "exported_at": time.time(),
        "profile": auth.public(u),
        "chats": threads,
        "reports": [json.loads(r["content"]) for r in db.many("select content from reports where user_id=?", (uid,))],
        "mood": db.many("select day, mood, intensity, energy, sleep, tags, note from moods where user_id=?", (uid,)),
        "journal": db.many("select created, title, body, mood, tags, private from journal where user_id=?", (uid,)),
        "selfcare": db.many("select activity_id, done_at, note from selfcare_log where user_id=?", (uid,)),
    }
    return JSONResponse(data, headers={"Content-Disposition": "attachment; filename=quadraminds-export.json"})


def wipe_content(uid):
    for t in ("threads", "assessments", "reports", "moods", "journal", "selfcare_log"):
        db.run(f"delete from {t} where user_id=?", (uid,))


@router.delete("/data")
def delete_data(u=Depends(current_user)):
    wipe_content(u["id"])
    from routes.companion import TEMP
    TEMP.pop(u["id"], None)
    return {"ok": True}


@router.post("/delete")
def delete_account(p: DeleteIn, resp: Response, u=Depends(current_user)):
    if not auth.check_pw(p.password, u["pw_hash"]):
        raise HTTPException(400, "Your password is not right.")
    from routes.companion import TEMP
    TEMP.pop(u["id"], None)
    db.run("delete from users where id=?", (u["id"],))  # cascades to everything else
    resp.delete_cookie(auth.COOKIE, path="/")
    return {"ok": True}
