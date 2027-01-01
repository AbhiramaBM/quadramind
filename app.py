from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Request
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles

import config
import db
from ai import llm_adapter
from auth import current_user, router as auth_router
from engine import mailer, psychology_kb, safety
from routes import account, admin, assess, companion, knowledge, selfcare, voice, wellbeing

WEB = config.ROOT / "web"


@asynccontextmanager
async def lifespan(app: FastAPI):
    db.init()
    psychology_kb.ensure_seeded()
    admin.auto_backup()
    yield


app = FastAPI(title="QuadraMinds", version=config.VERSION, lifespan=lifespan)


@app.middleware("http")
async def guard(request: Request, call_next):
    # every state-changing call has to come from our own page, which sets this header
    if request.method not in ("GET", "HEAD", "OPTIONS"):
        origin = request.headers.get("origin")
        same_origin = not origin or origin.split("://", 1)[-1] == request.headers.get("host")
        if request.headers.get("x-qm") != "1" or not same_origin:
            return JSONResponse({"detail": "Blocked."}, status_code=403)
    try:
        resp = await call_next(request)
    except Exception as e:  # log error type & route only, never user content
        db.log_error(request.url.path, type(e).__name__)
        return JSONResponse({"detail": "Something went wrong on the server. It has been noted on the diagnostics page."}, status_code=500)
    if request.url.path.startswith("/api/"):
        resp.headers["Cache-Control"] = "no-store"
    resp.headers.setdefault("X-Content-Type-Options", "nosniff")
    resp.headers.setdefault("Referrer-Policy", "no-referrer")
    return resp


@app.get("/api/health")
def health():
    return {"ok": True, "version": config.VERSION, "mode": llm_adapter.status()["mode"]}


@app.get("/api/status")
def status(u=Depends(current_user)):
    total = db.one("select count(*) n from knowledge_entries")["n"]
    verified = db.one("select count(*) n from knowledge_entries where verified=1")["n"]
    out = {
        "knowledge": {"ready": total > 0, "entries": total, "verified": verified, "topics": len(psychology_kb.TOPICS)},
        "llm": llm_adapter.status(),
        "mail": mailer.status(),
        "stt": voice.available(),
    }
    if not u["is_admin"]:
        out["llm"] = {"mode": out["llm"]["mode"], "configured": out["llm"]["configured"]}
    return out


@app.get("/api/safety")
def safety_info():
    return {"helplines": safety.helplines()}


@app.get("/favicon.ico")
def favicon():
    return Response(status_code=204)


for r in (auth_router, account.router, companion.router, assess.router, wellbeing.router, selfcare.router, knowledge.router, admin.router, voice.router):
    app.include_router(r)

app.mount("/static", StaticFiles(directory=WEB), name="static")


@app.get("/")
def index():
    return FileResponse(WEB / "index.html")


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("app:app", host="127.0.0.1", port=8000)
