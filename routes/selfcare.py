import time
from typing import List

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

import db
import ratelimit
from auth import current_user
from engine import selfcare

router = APIRouter(prefix="/api/selfcare")


class LogIn(BaseModel):
    activity_id: str
    note: str = Field(default="", max_length=300)


@router.get("/library")
def library(category: str = "", u=Depends(current_user)):
    items = [selfcare.public(a) for a in selfcare.LIBRARY if not category or a["category"] == category]
    return {"categories": selfcare.CATEGORIES, "items": items}


@router.get("/recommend")
def recommend(u=Depends(current_user)):
    out = selfcare.recommend(u)
    out["note"] = "Ideas to try, picked by matching your own history to a fixed library. They support everyday wellbeing and do not replace professional care."
    return out


@router.post("/log")
def log(p: LogIn, u=Depends(current_user)):
    ratelimit.check("selfcare_log", u["id"])
    if p.activity_id not in selfcare.BY_ID:
        raise HTTPException(404, "Unknown activity.")
    lid = db.run("insert into selfcare_log (user_id, activity_id, done_at, note) values (?,?,?,?)", (u["id"], p.activity_id, time.time(), p.note.strip()))
    return {"id": lid}


@router.get("/history")
def history(limit: int = Query(30, ge=1, le=100), offset: int = Query(0, ge=0), u=Depends(current_user)):
    rows = db.many("select id, activity_id, done_at, note from selfcare_log where user_id=? order by done_at desc limit ? offset ?", (u["id"], limit, offset))
    for r in rows:
        a = selfcare.BY_ID.get(r["activity_id"])
        r["title"] = a["title"] if a else r["activity_id"]
        r["category"] = a["category"] if a else ""
    total = db.one("select count(*) n from selfcare_log where user_id=?", (u["id"],))["n"]
    return {"total": total, "items": rows}


@router.delete("/log/{lid}")
def delete_log(lid: int, u=Depends(current_user)):
    db.run("delete from selfcare_log where id=? and user_id=?", (lid, u["id"]))
    return {"ok": True}
