from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

import config
import db
from ai import ollama
from auth import router as auth_router
from routes import account, assess, companion, voice, wellbeing

WEB = config.ROOT / "web"


@asynccontextmanager
async def lifespan(app: FastAPI):
    db.init()
    yield


app = FastAPI(title="QuadraMind", version="4.0.0", lifespan=lifespan)


@app.middleware("http")
async def guard(request: Request, call_next):
    # every state-changing call has to come from our own page, which sets this header
    if request.method not in ("GET", "HEAD", "OPTIONS") and request.headers.get("x-qm") != "1":
        return JSONResponse({"detail": "Blocked."}, status_code=403)
    resp = await call_next(request)
    if request.url.path.startswith("/api/"):
        resp.headers["Cache-Control"] = "no-store"
    resp.headers.setdefault("X-Content-Type-Options", "nosniff")
    resp.headers.setdefault("Referrer-Policy", "no-referrer")
    return resp


@app.exception_handler(ollama.AIUnavailable)
async def ai_down(request: Request, exc: ollama.AIUnavailable):
    return JSONResponse({"detail": exc.message, "code": exc.code}, status_code=503)


@app.get("/api/health")
async def health():
    return {"ai": await ollama.health(), "stt": voice.available()}


for r in (auth_router, account.router, companion.router, assess.router, wellbeing.router, voice.router):
    app.include_router(r)

app.mount("/static", StaticFiles(directory=WEB), name="static")


@app.get("/")
def index():
    return FileResponse(WEB / "index.html")


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("app:app", host="127.0.0.1", port=8000)
