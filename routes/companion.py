import asyncio
import json
import time
from itertools import count

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

import db
from ai import lang as L, ollama, prompts, risk
from auth import current_user
from engine import safety

router = APIRouter(prefix="/api/companion")

# chats live here, in memory only, when the user has switched "save chats" off
TEMP = {}
_ids = count(1)


class MessageIn(BaseModel):
    content: str = Field(min_length=1, max_length=4000)


def _temp(uid):
    return TEMP.setdefault(uid, {})


def _owned(u, tid):
    if tid < 0:
        t = _temp(u["id"]).get(tid)
        if not t:
            raise HTTPException(404, "Chat not found.")
        return t
    row = db.one("select * from threads where id=? and user_id=?", (tid, u["id"]))
    if not row:
        raise HTTPException(404, "Chat not found.")
    return row


@router.get("/threads")
def threads(u=Depends(current_user)):
    rows = db.many("select id, title, updated from threads where user_id=? order by updated desc", (u["id"],))
    tmp = [{"id": k, "title": v["title"], "updated": v["updated"], "temporary": True} for k, v in _temp(u["id"]).items()]
    return sorted(rows + tmp, key=lambda r: -r["updated"])


@router.post("/threads")
def new_thread(u=Depends(current_user)):
    now = time.time()
    if u["save_chats"]:
        return {"id": db.run("insert into threads (user_id, title, created, updated) values (?,?,?,?)", (u["id"], "New chat", now, now)),
                "title": "New chat", "temporary": False}
    tid = -next(_ids)
    _temp(u["id"])[tid] = {"title": "New chat", "updated": now, "messages": []}
    return {"id": tid, "title": "New chat", "temporary": True}


@router.get("/threads/{tid}/messages")
def messages(tid: int, u=Depends(current_user)):
    t = _owned(u, tid)
    if tid < 0:
        return t["messages"]
    return db.many("select id, role, content, created from messages where thread_id=? order by id", (tid,))


@router.delete("/threads/{tid}")
def delete_thread(tid: int, u=Depends(current_user)):
    _owned(u, tid)
    if tid < 0:
        _temp(u["id"]).pop(tid, None)
    else:
        db.run("delete from threads where id=?", (tid,))
    return {"ok": True}


def _sse(obj):
    return f"data: {json.dumps(obj, ensure_ascii=False)}\n\n"


@router.post("/threads/{tid}/messages")
async def send(tid: int, p: MessageIn, u=Depends(current_user)):
    t = _owned(u, tid)
    content = p.content.strip()
    if tid < 0:
        history = t["messages"]
    else:
        history = db.many("select role, content from messages where thread_id=? order by id", (tid,))
    history = [{"role": m["role"], "content": m["content"]} for m in history][-16:]

    lang = L.resolve(content, u["language"])
    msgs = prompts.companion_messages(history + [{"role": "user", "content": content}], L.rule(lang, u["language"]), u["name"])
    kw = bool(risk.keyword(content))

    async def gen():
        risk_task = None
        if kw:
            yield _sse({"type": "risk", "banner": safety.banner("crisis")})
        else:
            risk_task = asyncio.create_task(risk.level(content))
        reply = []
        try:
            async for piece in ollama.stream(msgs):
                reply.append(piece)
                yield _sse({"type": "token", "t": piece})
        except ollama.AIUnavailable as e:
            if risk_task:
                risk_task.cancel()
            yield _sse({"type": "error", "message": e.message, "code": e.code})
            return
        text = "".join(reply).strip()
        now = time.time()
        if tid < 0:
            t["messages"] += [{"role": "user", "content": content, "created": now}, {"role": "assistant", "content": text, "created": now}]
            if t["title"] == "New chat":
                t["title"] = content[:40]
            t["updated"] = now
        else:
            db.run("insert into messages (thread_id, role, content, created) values (?,?,?,?)", (tid, "user", content, now))
            db.run("insert into messages (thread_id, role, content, created) values (?,?,?,?)", (tid, "assistant", text, now))
            title = content[:40] if t["title"] == "New chat" else t["title"]
            db.run("update threads set title=?, updated=? where id=?", (title, now, tid))
        if risk_task:
            lvl = await risk_task
            if lvl != "none":
                yield _sse({"type": "risk", "banner": safety.banner(lvl)})
        yield _sse({"type": "done", "language": lang["code"]})

    return StreamingResponse(gen(), media_type="text/event-stream", headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"})
