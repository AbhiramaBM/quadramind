import asyncio
import json
import time
from itertools import count

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

import db
import ratelimit
from ai import lang as L, nlp, ollama, prompts, risk
from auth import current_user
from engine import safety

router = APIRouter(prefix="/api/companion")

WINDOW = 16  # messages sent to the model each turn
MODES = list(prompts.MODES)

# chats live here, in memory only, when the user has switched "save chats" off
TEMP = {}
_tids = count(1)
_mids = count(1)


class MessageIn(BaseModel):
    content: str = Field(min_length=1, max_length=4000)


class ThreadIn(BaseModel):
    mode: str = "general"


class ThreadPatch(BaseModel):
    title: str | None = Field(default=None, max_length=80)
    mode: str | None = None


def _check_mode(m):
    if m not in MODES:
        raise HTTPException(400, "Unknown conversation mode.")


def _temp(uid):
    return TEMP.setdefault(uid, {})


def _owned(u, tid):
    """Returns (thread dict, is_temp)."""
    if tid < 0:
        t = _temp(u["id"]).get(tid)
        if not t:
            raise HTTPException(404, "Chat not found.")
        return t, True
    row = db.one("select * from threads where id=? and user_id=?", (tid, u["id"]))
    if not row:
        raise HTTPException(404, "Chat not found.")
    return row, False


def _esc(q):
    return q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


@router.get("/threads")
def threads(q: str = "", limit: int = Query(30, ge=1, le=100), offset: int = Query(0, ge=0), u=Depends(current_user)):
    q = q.strip()[:80]
    if q:
        like = f"%{_esc(q)}%"
        rows = db.many(
            "select id, title, mode, updated from threads t where user_id=? and (title like ? escape '\\' or exists "
            "(select 1 from messages m where m.thread_id=t.id and m.content like ? escape '\\')) order by updated desc limit ? offset ?",
            (u["id"], like, like, limit, offset))
    else:
        rows = db.many("select id, title, mode, updated from threads where user_id=? order by updated desc limit ? offset ?", (u["id"], limit, offset))
    tmp = []
    for k, v in _temp(u["id"]).items():
        if not q or q.lower() in v["title"].lower() or any(q.lower() in m["content"].lower() for m in v["messages"]):
            tmp.append({"id": k, "title": v["title"], "mode": v["mode"], "updated": v["updated"], "temporary": True})
    return sorted(rows + tmp, key=lambda r: -r["updated"])


@router.post("/threads")
def new_thread(p: ThreadIn = ThreadIn(), u=Depends(current_user)):
    _check_mode(p.mode)
    now = time.time()
    if u["save_chats"]:
        tid = db.run("insert into threads (user_id, title, created, updated, mode) values (?,?,?,?,?)", (u["id"], "New chat", now, now, p.mode))
        return {"id": tid, "title": "New chat", "mode": p.mode, "temporary": False}
    tid = -next(_tids)
    _temp(u["id"])[tid] = {"title": "New chat", "mode": p.mode, "updated": now, "messages": []}
    return {"id": tid, "title": "New chat", "mode": p.mode, "temporary": True}


@router.patch("/threads/{tid}")
def patch_thread(tid: int, p: ThreadPatch, u=Depends(current_user)):
    t, tmp = _owned(u, tid)
    if p.mode is not None:
        _check_mode(p.mode)
    if tmp:
        if p.title is not None and p.title.strip():
            t["title"] = p.title.strip()
        if p.mode is not None:
            t["mode"] = p.mode
    else:
        if p.title is not None and p.title.strip():
            db.run("update threads set title=? where id=?", (p.title.strip(), tid))
        if p.mode is not None:
            db.run("update threads set mode=? where id=?", (p.mode, tid))
    return {"ok": True}


@router.get("/threads/{tid}/messages")
def messages(tid: int, before: int = 0, limit: int = Query(40, ge=1, le=100), u=Depends(current_user)):
    t, tmp = _owned(u, tid)
    if tmp:
        rows = [m for m in t["messages"] if not before or m["id"] < before]
        more = len(rows) > limit
        rows = rows[-limit:]
    else:
        if before:
            rows = db.many("select id, role, content, created from messages where thread_id=? and id<? order by id desc limit ?", (tid, before, limit + 1))
        else:
            rows = db.many("select id, role, content, created from messages where thread_id=? order by id desc limit ?", (tid, limit + 1))
        more = len(rows) > limit
        rows = list(reversed(rows[:limit]))
    out = [{"id": m["id"], "role": m["role"], "content": m["content"], "created": m["created"]} for m in rows]
    return {"thread": {"id": tid, "title": t["title"], "mode": t["mode"], "temporary": tmp}, "messages": out, "has_more": more}


@router.post("/threads/{tid}/clear")
def clear(tid: int, u=Depends(current_user)):
    t, tmp = _owned(u, tid)
    if tmp:
        t["messages"].clear()
    else:
        db.run("delete from messages where thread_id=?", (tid,))
    return {"ok": True}


@router.delete("/threads/{tid}")
def delete_thread(tid: int, u=Depends(current_user)):
    _, tmp = _owned(u, tid)
    if tmp:
        _temp(u["id"]).pop(tid, None)
    else:
        db.run("delete from threads where id=?", (tid,))
    return {"ok": True}


@router.get("/patterns")
def patterns(u=Depends(current_user)):
    rows = db.many(
        "select m.emotion, m.sentiment, m.created from messages m join threads t on t.id=m.thread_id "
        "where t.user_id=? and m.role='user' and m.created>? order by m.id desc limit 500", (u["id"], time.time() - 30 * 86400))
    out = nlp.patterns(rows)
    out["note"] = ("Counted from words in your own saved messages with a simple word list. It is a rough guide to what comes up, "
                   "not a measure of how you are, and it only covers English and some romanized Hindi and Kannada.")
    return out


# ---------- storage helpers that hide saved vs unsaved chats ----------

def _history(t, tmp, tid):
    if tmp:
        rows = t["messages"]
        recent, older = rows[-WINDOW:], rows[:-WINDOW]
    else:
        recent = list(reversed(db.many("select id, role, content from messages where thread_id=? order by id desc limit ?", (tid, WINDOW))))
        older = []
        if len(recent) == WINDOW:
            older = db.many("select content, emotion from messages where thread_id=? and role='user' and id<? order by id desc limit 60", (tid, recent[0]["id"]))
    return recent, older


def _memory(older):
    if not older:
        return ""
    words = nlp.keywords([m["content"] for m in older])
    emo = nlp.patterns([{"emotion": m.get("emotion", "")} for m in older])["emotions"]
    bits = []
    if words:
        bits.append("topics that came up: " + ", ".join(words))
    if emo:
        bits.append("feelings they expressed: " + ", ".join(e["name"] for e in emo[:3]))
    return ("Earlier in this same conversation (older than the messages you can see) " + "; ".join(bits) + ". "
            "Treat this as a loose reminder only.") if bits else ""


def _add(t, tmp, tid, role, content, a=None):
    now = time.time()
    a = a or {}
    if tmp:
        m = {"id": next(_mids), "role": role, "content": content, "created": now}
        t["messages"].append(m)
        t["updated"] = now
        return m["id"]
    mid = db.run("insert into messages (thread_id, role, content, created, emotion, sentiment, intent) values (?,?,?,?,?,?,?)",
                 (tid, role, content, now, ",".join(a.get("emotions", [])), a.get("sentiment"), a.get("intent", "")))
    db.run("update threads set updated=? where id=?", (now, tid))
    return mid


def _drop(t, tmp, mid):
    if tmp:
        t["messages"][:] = [m for m in t["messages"] if m["id"] != mid]
    else:
        db.run("delete from messages where id=?", (mid,))


def _sse(obj):
    return f"data: {json.dumps(obj, ensure_ascii=False)}\n\n"


def _stream_reply(u, tid, t, tmp, content, user_mid, analysis, replace_mid=None):
    """SSE generator. The user's message is already stored; the reply is stored even if the person presses Stop."""
    recent, older = _history(t, tmp, tid)
    history = [{"role": m["role"], "content": m["content"]} for m in recent if m["id"] != replace_mid]
    if not history or history[-1]["role"] != "user":
        history.append({"role": "user", "content": content})
    lang = L.resolve(content, u["language"])
    msgs = prompts.companion_messages(history, L.rule(lang, u["language"]), u["name"], t["mode"], nlp.hint(analysis), _memory(older))
    kw = bool(risk.keyword(content))

    async def gen():
        risk_task = None
        reply = []
        failed = False
        try:
            if kw:
                yield _sse({"type": "risk", "banner": safety.banner("crisis")})
            else:
                risk_task = asyncio.create_task(risk.level(content))
            try:
                async for piece in ollama.stream(msgs):
                    reply.append(piece)
                    yield _sse({"type": "token", "t": piece})
            except ollama.AIUnavailable as e:
                failed = True
                db.log_error("companion", e.code)
                yield _sse({"type": "error", "message": e.message, "code": e.code})
        finally:
            text = "".join(reply).strip()
            if failed and not text:
                if user_mid is not None:
                    _drop(t, tmp, user_mid)
            elif text:
                _add(t, tmp, tid, "assistant", text)
                if replace_mid is not None:
                    _drop(t, tmp, replace_mid)
                if t["title"] == "New chat":
                    title = content[:40]
                    if tmp:
                        t["title"] = title
                    else:
                        db.run("update threads set title=? where id=?", (title, tid))
            if risk_task and (failed or not text):
                risk_task.cancel()
        if failed:
            return
        if risk_task:
            lvl = await risk_task
            if lvl != "none":
                yield _sse({"type": "risk", "banner": safety.banner(lvl)})
        yield _sse({"type": "done", "language": lang["code"], "emotions": analysis["emotions"]})

    return StreamingResponse(gen(), media_type="text/event-stream", headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"})


@router.post("/threads/{tid}/messages")
async def send(tid: int, p: MessageIn, u=Depends(current_user)):
    ratelimit.check("chat", u["id"])
    t, tmp = _owned(u, tid)
    content = p.content.strip()
    if not content:
        raise HTTPException(400, "Write a message first.")
    analysis = nlp.analyze(content)
    mid = _add(t, tmp, tid, "user", content, analysis)
    return _stream_reply(u, tid, t, tmp, content, mid, analysis)


@router.post("/threads/{tid}/regenerate")
async def regenerate(tid: int, u=Depends(current_user)):
    ratelimit.check("chat", u["id"])
    t, tmp = _owned(u, tid)
    if tmp:
        rows = t["messages"]
    else:
        rows = db.many("select id, role, content from messages where thread_id=? order by id desc limit 2", (tid,))
        rows = list(reversed(rows))
    if len(rows) < 2 or rows[-1]["role"] != "assistant" or rows[-2]["role"] != "user":
        raise HTTPException(400, "There is no reply to redo.")
    last_user = rows[-2]
    return _stream_reply(u, tid, t, tmp, last_user["content"], None, nlp.analyze(last_user["content"]), replace_mid=rows[-1]["id"])
