from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Request
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

import config
import db
from ai import ollama
from auth import current_user, router as auth_router
from engine import safety
from routes import account, admin, assess, companion, selfcare, voice, wellbeing

WEB = config.ROOT / "web"


@asynccontextmanager
async def lifespan(app: FastAPI):
    db.init()
    admin.apply_settings()
    admin.auto_backup()
    yield


app = FastAPI(title="QuadraMind", version=config.VERSION, lifespan=lifespan)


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
    except Exception as e:  # last resort: log the kind of error only, never request content
        db.log_error(request.url.path, type(e).__name__)
        return JSONResponse({"detail": "Something went wrong on the server. It has been noted on the diagnostics page."}, status_code=500)
    if request.url.path.startswith("/api/"):
        resp.headers["Cache-Control"] = "no-store"
    resp.headers.setdefault("X-Content-Type-Options", "nosniff")
    resp.headers.setdefault("Referrer-Policy", "no-referrer")
    return resp


@app.exception_handler(ollama.AIUnavailable)
async def ai_down(request: Request, exc: ollama.AIUnavailable):
    return JSONResponse({"detail": exc.message, "code": exc.code}, status_code=503)


@app.get("/api/health")
def health():
    return {"ok": True, "version": config.VERSION}


@app.get("/api/status")
async def status(u=Depends(current_user)):
    ai = await ollama.health()
    out = {"ai": {"up": ai["up"], "model_ready": ai["model_ready"]}, "stt": voice.available()}
    if u["is_admin"]:
        out["ai"]["model"] = config.MODEL
    return out


@app.get("/api/safety")
def safety_info():
    return {"helplines": safety.helplines()}


for r in (auth_router, account.router, companion.router, assess.router, wellbeing.router, selfcare.router, admin.router, voice.router):
    app.include_router(r)

app.mount("/static", StaticFiles(directory=WEB), name="static")


@app.get("/")
def index():
    return FileResponse(WEB / "index.html")


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("app:app", host="127.0.0.1", port=8000)
