import json
from typing import Dict, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

import db
from assess import flow, report
from auth import current_user

router = APIRouter(prefix="/api")

ENTRY_POINTS = {
    "feeling": ["Happy", "Sad", "Stressed", "Anxious", "Lonely", "Angry", "Confused", "Overthinking",
                "Emotionally exhausted", "Unmotivated", "Fearful", "Empty"],
    "problem": ["Family", "Relationships", "Friendships", "Academics", "Career", "Work pressure", "Sleep difficulties",
                "Low confidence", "Social anxiety", "Emotional attachment", "Something personal"],
    "self": ["Self-esteem", "Emotional intelligence", "Attachment patterns", "Communication behaviour",
             "Stress management", "Personality tendencies", "Emotional regulation"],
}


class StartIn(BaseModel):
    kind: str = Field(pattern="^(feeling|problem|self|own)$")
    value: str = Field(min_length=1, max_length=1500)


class AnswerIn(BaseModel):
    text: str = Field(default="", max_length=2000)
    kind: str = Field(default="text", pattern="^(text|choice|voice|skip)$")


class ScaleIn(BaseModel):
    responses: Dict[str, int]


@router.get("/assess/options")
def options(u=Depends(current_user)):
    return ENTRY_POINTS


@router.get("/assess")
def listing(u=Depends(current_user)):
    return flow.listing(u)


@router.post("/assess")
async def start(p: StartIn, u=Depends(current_user)):
    return await flow.start(u, p.kind, p.value, u["language"])


@router.get("/assess/{aid}")
def get(aid: int, u=Depends(current_user)):
    status, state = flow.load(u["id"], aid)
    return flow.view(aid, status, state)


@router.post("/assess/{aid}/answer")
async def answer(aid: int, p: AnswerIn, u=Depends(current_user)):
    return await flow.answer(u, aid, p.text, p.kind, u["language"])


@router.post("/assess/{aid}/finish")
def finish(aid: int, u=Depends(current_user)):
    return flow.finish(u, aid)


@router.get("/assess/{aid}/screening")
async def screening(aid: int, u=Depends(current_user)):
    return await flow.screening(u, aid, u["language"])


@router.get("/assess/{aid}/scale/{sid}")
def scale(aid: int, sid: str, u=Depends(current_user)):
    return flow.scale_detail(u, aid, sid)


@router.post("/assess/{aid}/scale/{sid}")
def submit(aid: int, sid: str, p: ScaleIn, u=Depends(current_user)):
    return flow.submit_scale(u, aid, sid, p.responses)


@router.post("/assess/{aid}/skip-scales")
def skip(aid: int, u=Depends(current_user)):
    return flow.skip_scales(u, aid)


@router.post("/assess/{aid}/report")
async def make_report(aid: int, u=Depends(current_user)):
    return await report.build(u, aid)


@router.delete("/assess/{aid}")
def discard(aid: int, u=Depends(current_user)):
    return flow.discard(u, aid)


@router.get("/reports")
def reports(u=Depends(current_user)):
    rows = db.many("select id, created, title, content from reports where user_id=? order by created desc", (u["id"],))
    out = []
    for r in rows:
        c = json.loads(r["content"])
        out.append({"id": r["id"], "created": r["created"], "title": r["title"],
                    "level": c["safety"]["level"], "help": c["professional_help"]["level"]})
    return out


@router.get("/reports/{rid}")
def one_report(rid: int, u=Depends(current_user)):
    row = db.one("select * from reports where id=? and user_id=?", (rid, u["id"]))
    if not row:
        raise HTTPException(404, "Report not found.")
    c = json.loads(row["content"])
    c["id"] = row["id"]
    return c


@router.delete("/reports/{rid}")
def delete_report(rid: int, u=Depends(current_user)):
    db.run("delete from reports where id=? and user_id=?", (rid, u["id"]))
    return {"ok": True}
