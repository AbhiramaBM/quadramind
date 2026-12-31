import json
from typing import Dict, Optional

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field

import db
import ratelimit
from assess import export, flow, report
from auth import current_user

router = APIRouter(prefix="/api")

ENTRY_POINTS = {
    "feeling": ["Happy", "Sad", "Stressed", "Anxious", "Lonely", "Angry", "Confused", "Overthinking",
                "Emotionally exhausted", "Unmotivated", "Fearful", "Empty"],
    "problem": ["Family", "Relationships", "Friendships", "Academics", "Career", "Work pressure", "Sleep difficulties",
                "Low confidence", "Social anxiety", "Emotional attachment", "Something personal"],
    "category": ["Stress", "Anxiety-related symptoms", "Sleep quality", "Emotional wellbeing", "Academic pressure",
                 "Social and relationship difficulties", "Self-confidence", "General mood"],
    "self": ["Self-esteem", "Emotional intelligence", "Attachment patterns", "Communication behaviour",
             "Stress management", "Personality tendencies", "Emotional regulation"],
}


class StartIn(BaseModel):
    kind: str = Field(pattern="^(feeling|problem|self|category|own)$")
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
    ratelimit.check("assess_answer", u["id"])
    if p.kind != "own" and p.value not in ENTRY_POINTS.get(p.kind, []):
        raise HTTPException(400, "Choose one of the listed options, or describe it in your own words.")
    return await flow.start(u, p.kind, p.value, u["language"])


@router.get("/assess/{aid}")
def get(aid: int, u=Depends(current_user)):
    status, state = flow.load(u["id"], aid)
    return flow.view(aid, status, state)


@router.post("/assess/{aid}/answer")
async def answer(aid: int, p: AnswerIn, u=Depends(current_user)):
    ratelimit.check("assess_answer", u["id"])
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
    ratelimit.check("report", u["id"])
    return await report.build(u, aid)


@router.delete("/assess/{aid}")
def discard(aid: int, u=Depends(current_user)):
    return flow.discard(u, aid)


def _load_report(u, rid):
    row = db.one("select * from reports where id=? and user_id=?", (rid, u["id"]))
    if not row:
        raise HTTPException(404, "Report not found.")
    c = json.loads(row["content"])
    c["id"] = row["id"]
    return c


@router.get("/reports")
def reports(limit: int = 50, offset: int = 0, u=Depends(current_user)):
    limit = max(1, min(limit, 100))
    rows = db.many("select id, created, title, content from reports where user_id=? order by created desc limit ? offset ?", (u["id"], limit, max(0, offset)))
    out = []
    for r in rows:
        c = json.loads(r["content"])
        out.append({"id": r["id"], "created": r["created"], "title": r["title"], "level": c["safety"]["level"],
                    "help": c["professional_help"]["level"], "category": c.get("category", ""), "concern": c["entry"]["value"],
                    "scores": [{"id": s["id"], "name": s["name"], "total": s["total"], "max": s["max"], "band": s["band"]} for s in c.get("scores", [])]})
    return out


@router.get("/reports/compare")
def compare(a: int, b: int, u=Depends(current_user)):
    return export.compare(_load_report(u, a), _load_report(u, b))


@router.get("/reports/{rid}")
def one_report(rid: int, u=Depends(current_user)):
    return _load_report(u, rid)


@router.get("/reports/{rid}/download")
def download(rid: int, format: str = "html", u=Depends(current_user)):
    c = _load_report(u, rid)
    if format == "json":
        return Response(json.dumps(c, ensure_ascii=False, indent=1), media_type="application/json",
                        headers={"Content-Disposition": f"attachment; filename=quadramind-report-{rid}.json"})
    if format != "html":
        raise HTTPException(400, "Choose html or json.")
    return Response(export.to_html(c), media_type="text/html; charset=utf-8",
                    headers={"Content-Disposition": f"attachment; filename=quadramind-report-{rid}.html"})


@router.delete("/reports/{rid}")
def delete_report(rid: int, u=Depends(current_user)):
    db.run("delete from reports where id=? and user_id=?", (rid, u["id"]))
    return {"ok": True}
