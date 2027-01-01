import json
import time
from itertools import count

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

import db
import ratelimit
from ai import companion_engine, nlp
from auth import current_user
from engine import safety

router = APIRouter(prefix="/api/companion")

WINDOW = 16
MODES = ["general", "stress", "anxiety", "relationship", "motivation", "academic", "reflection"]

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


class FeedbackIn(BaseModel):
    feedback: int = Field(ge=-1, le=1)


def _check_mode(m):
    if m not in MODES:
        raise HTTPException(400, "Unknown conversation mode.")


def _temp(uid):
    return TEMP.setdefault(uid, {})


def _owned(u, tid):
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


def _jloads(raw, default):
    try:
        return json.loads(raw or "")
    except Exception:
        return default


def _format_msg(m):
    return {
        "id": m["id"],
        "role": m["role"],
        "content": m["content"],
        "created": m["created"],
        "topic": m.get("topic", ""),
        "references": _jloads(m.get("references_json"), []),
        "followups": _jloads(m.get("followups_json"), []),
        "source_mode": m.get("source_mode", "knowledge_engine"),
        "feedback": m.get("feedback", 0),
        "emotion_state": m.get("emotion_state", ""),
    }


@router.get("/threads")
def threads(q: str = "", limit: int = Query(30, ge=1, le=100), offset: int = Query(0, ge=0), u=Depends(current_user)):
    q = q.strip()[:80]
    if q:
        like = f"%{_esc(q)}%"
        rows = db.many(
            "select id, title, mode, created, updated from threads t where user_id=? and (title like ? escape '\\' or exists "
            "(select 1 from messages m where m.thread_id=t.id and m.content like ? escape '\\')) order by updated desc limit ? offset ?",
            (u["id"], like, like, limit, offset),
        )
    else:
        rows = db.many("select id, title, mode, created, updated from threads where user_id=? order by updated desc limit ? offset ?", (u["id"], limit, offset))
    tmp = []
    for k, v in _temp(u["id"]).items():
        if not q or q.lower() in v["title"].lower() or any(q.lower() in m["content"].lower() for m in v["messages"]):
            tmp.append({"id": k, "title": v["title"], "mode": v["mode"], "created": v["updated"], "updated": v["updated"], "temporary": True})
    return sorted(rows + tmp, key=lambda r: -r["updated"])


@router.get("/history")
def conversation_history(q: str = "", mode: str = "", u=Depends(current_user)):
    """Enriched conversation history list for the Conversation History view."""
    list_rows = threads(q=q, limit=100, offset=0, u=u)
    if mode:
        list_rows = [r for r in list_rows if r["mode"] == mode]
    out = []
    for r in list_rows:
        tid = r["id"]
        if r.get("temporary"):
            msgs = _temp(u["id"]).get(tid, {}).get("messages", [])
            cnt = len(msgs)
            last_topic = next((m.get("topic", "") for m in reversed(msgs) if m.get("topic")), "")
            preview = msgs[-1]["content"][:120] if msgs else ""
        else:
            cnt = db.one("select count(*) n from messages where thread_id=?", (tid,))["n"]
            last_bot = db.one("select topic, content from messages where thread_id=? and role='assistant' order by id desc limit 1", (tid,))
            last_topic = last_bot["topic"] if last_bot else ""
            preview = last_bot["content"][:120] if last_bot else ""
        out.append({**r, "message_count": cnt, "last_topic": last_topic, "preview": preview})
    return {"items": out}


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
        cols = "id, role, content, created, topic, references_json, followups_json, source_mode, feedback, emotion_state"
        if before:
            rows = db.many(f"select {cols} from messages where thread_id=? and id<? order by id desc limit ?", (tid, before, limit + 1))
        else:
            rows = db.many(f"select {cols} from messages where thread_id=? order by id desc limit ?", (tid, limit + 1))
        more = len(rows) > limit
        rows = list(reversed(rows[:limit]))
    out = [_format_msg(m) for m in rows]
    return {"thread": {"id": tid, "title": t["title"], "mode": t["mode"], "temporary": tmp}, "messages": out, "has_more": more}


@router.post("/messages/{mid}/feedback")
def set_feedback(mid: int, p: FeedbackIn, u=Depends(current_user)):
    if mid > 0:
        row = db.one(
            "select m.id from messages m join threads t on t.id=m.thread_id where m.id=? and t.user_id=?",
            (mid, u["id"]),
        )
        if not row:
            raise HTTPException(404, "Message not found.")
        db.run("update messages set feedback=? where id=?", (p.feedback, mid))
        return {"ok": True, "feedback": p.feedback}
    for t in _temp(u["id"]).values():
        for m in t["messages"]:
            if m["id"] == mid:
                m["feedback"] = p.feedback
                return {"ok": True, "feedback": p.feedback}
    raise HTTPException(404, "Message not found.")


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
        "where t.user_id=? and m.role='user' and m.created>? order by m.id desc limit 500",
        (u["id"], time.time() - 30 * 86400),
    )
    out = nlp.patterns(rows)
    out["note"] = (
        "Counted from words in your own saved messages with a local word list. It is a rough guide to what comes up, "
        "not a measure of clinical state."
    )
    return out


def _history(t, tmp, tid):
    if tmp:
        rows = t["messages"]
        return rows[-WINDOW:], rows[:-WINDOW]
    recent = list(reversed(db.many(
        "select id, role, content, references_json from messages where thread_id=? order by id desc limit ?",
        (tid, WINDOW),
    )))
    return recent, []


def _add(t, tmp, tid, role, content, a=None, meta=None):
    now = time.time()
    a = a or {}
    meta = meta or {}
    refs_json = db.dumps(meta.get("references") or [])
    fups_json = db.dumps(meta.get("followups") or [])
    topic = meta.get("topic", "")
    source_mode = meta.get("source_mode", "knowledge_engine")
    emo_state = meta.get("emotion_state", "")
    if tmp:
        m = {
            "id": next(_mids),
            "role": role,
            "content": content,
            "created": now,
            "topic": topic,
            "references_json": refs_json,
            "followups_json": fups_json,
            "source_mode": source_mode,
            "feedback": 0,
            "emotion_state": emo_state,
        }
        t["messages"].append(m)
        t["updated"] = now
        return m["id"], now
    mid = db.run(
        "insert into messages (thread_id, role, content, created, emotion, sentiment, intent, topic, references_json, followups_json, source_mode, feedback, emotion_state) "
        "values (?,?,?,?,?,?,?,?,?,?,?,?,?)",
        (tid, role, content, now, ",".join(a.get("emotions", [])), a.get("sentiment"), a.get("intent", ""),
         topic, refs_json, fups_json, source_mode, 0, emo_state),
    )
    db.run("update threads set updated=? where id=?", (now, tid))
    return mid, now


def _drop(t, tmp, mid):
    if tmp:
        t["messages"][:] = [m for m in t["messages"] if m["id"] != mid]
    else:
        db.run("delete from messages where id=?", (mid,))


def _sse(obj):
    return f"data: {json.dumps(obj, ensure_ascii=False)}\n\n"


def _stream_reply(u, tid, t, tmp, content, user_mid, replace_mid=None):
    recent, _ = _history(t, tmp, tid)
    history = [{"role": m["role"], "content": m["content"]} for m in recent if m["id"] != replace_mid]
    if not history or history[-1]["role"] != "user":
        history.append({"role": "user", "content": content})

    seen_ids = []
    for m in recent:
        if m["role"] == "assistant" and m["id"] != replace_mid:
            for ref in _jloads(m.get("references_json"), []):
                if ref.get("knowledge_id"):
                    seen_ids.append(ref["knowledge_id"])

    async def gen():
        try:
            result = await companion_engine.generate_reply(u, content, history, mode=t["mode"], seen_knowledge_ids=seen_ids[-4:])
        except Exception as e:
            db.log_error("companion", type(e).__name__)
            if user_mid is not None:
                _drop(t, tmp, user_mid)
            yield _sse({"type": "error", "message": "Something went wrong while retrieving psychology knowledge."})
            return

        if result["risk"] != "none":
            yield _sse({"type": "risk", "banner": safety.banner(result["risk"])})

        reply_text = result["reply"]
        chunks = reply_text.split(" ")
        buf = []
        for idx, word in enumerate(chunks):
            buf.append(word)
            if len(buf) >= 3 or idx == len(chunks) - 1:
                piece = " ".join(buf) + ("" if idx == len(chunks) - 1 else " ")
                buf = []
                yield _sse({"type": "token", "t": piece})

        bot_mid, bot_ts = _add(
            t, tmp, tid, "assistant", reply_text,
            meta={
                "topic": result["topic"],
                "references": result["references"],
                "followups": result["followups"],
                "source_mode": result["source_mode"],
                "emotion_state": result["emotion_state"],
            },
        )
        if replace_mid is not None:
            _drop(t, tmp, replace_mid)
        if t["title"] == "New chat":
            title = content[:40]
            if tmp:
                t["title"] = title
            else:
                db.run("update threads set title=? where id=?", (title, tid))

        yield _sse({
            "type": "done",
            "id": bot_mid,
            "created": bot_ts,
            "topic": result["topic"],
            "emotion_state": result["emotion_state"],
            "language": result["lang"]["code"],
            "emotions": result["analysis"]["emotions"],
            "references": result["references"],
            "followups": result["followups"],
            "related_topics": result["related_topics"],
            "source_mode": result["source_mode"],
        })

    return StreamingResponse(gen(), media_type="text/event-stream", headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"})


@router.post("/threads/{tid}/messages")
async def send(tid: int, p: MessageIn, u=Depends(current_user)):
    ratelimit.check("chat", u["id"])
    t, tmp = _owned(u, tid)
    content = p.content.strip()
    if not content:
        raise HTTPException(400, "Write a message first.")
    analysis = nlp.analyze(content)
    mid, _ = _add(t, tmp, tid, "user", content, analysis)
    return _stream_reply(u, tid, t, tmp, content, mid)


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
    return _stream_reply(u, tid, t, tmp, last_user["content"], None, replace_mid=rows[-1]["id"])
