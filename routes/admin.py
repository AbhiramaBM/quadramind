import os
import shutil
import time
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

import config
import db
from ai import ollama
from auth import require_admin
from routes import voice

router = APIRouter(prefix="/api/admin")


def backup_dir():
    d = config.DATA_DIR / "backups"
    d.mkdir(parents=True, exist_ok=True)
    return d


def list_backups():
    files = sorted(backup_dir().glob("quadramind-*.db"), reverse=True)
    return [{"name": f.name, "size": f.stat().st_size, "created": f.stat().st_mtime} for f in files]


def make_backup():
    name = f"quadramind-{datetime.now().strftime('%Y%m%d-%H%M%S')}.db"
    db.backup_to(backup_dir() / name)
    for old in sorted(backup_dir().glob("quadramind-*.db"), reverse=True)[config.BACKUP_KEEP:]:
        old.unlink()
    return name


def auto_backup():
    """One backup a day at most, taken when the server starts."""
    try:
        b = list_backups()
        if db.one("select count(*) n from users")["n"] and (not b or time.time() - b[0]["created"] > 86400):
            make_backup()
    except Exception as e:
        db.log_error("backup", type(e).__name__)


def apply_settings():
    m = db.get_setting("model")
    if m:
        config.MODEL = m
    t = db.get_setting("timeout")
    if t:
        config.OLLAMA_TIMEOUT = float(t)


def _dir_size(p):
    return sum(f.stat().st_size for f in p.rglob("*") if f.is_file())


@router.get("/diagnostics")
async def diagnostics(u=Depends(require_admin)):
    ai = await ollama.health()
    try:
        with db.conn() as c:
            check = c.execute("pragma quick_check").fetchone()[0]
        db_ok = check == "ok"
    except Exception:
        db_ok, check = False, "could not open"
    counts = {t: db.one(f"select count(*) n from {t}")["n"] for t in ("users", "threads", "messages", "assessments", "reports", "moods", "journal", "selfcare_log")}
    usage = shutil.disk_usage(config.DATA_DIR)
    return {
        "backend": {"status": "running", "version": config.VERSION},
        "database": {"ok": db_ok, "detail": check, "size": db.path().stat().st_size, "rows": counts},
        "ai": {"up": ai["up"], "model": config.MODEL, "model_ready": ai["model_ready"], "installed": ai["models"], "timeout": config.OLLAMA_TIMEOUT},
        "speech": {"local_stt": voice.available(), "whisper_model": config.WHISPER_MODEL},
        "storage": {"data_folder": _dir_size(config.DATA_DIR), "disk_free": usage.free},
        "backups": list_backups(),
        "errors": db.many("select ts, where_, kind, note from app_errors order by id desc limit 30"),
    }


class ModelIn(BaseModel):
    model: str = Field(min_length=1, max_length=100)
    timeout: float | None = Field(default=None, ge=10, le=1800)


@router.put("/model")
async def set_model(p: ModelIn, u=Depends(require_admin)):
    ai = await ollama.health()
    if not ai["up"]:
        raise HTTPException(503, "Ollama is not running, so the list of installed models cannot be checked.")
    names = ai["models"]
    if p.model not in names and f"{p.model}:latest" not in names:
        raise HTTPException(400, f"That model is not installed. Run: ollama pull {p.model}")
    config.MODEL = p.model
    db.set_setting("model", p.model)
    if p.timeout:
        config.OLLAMA_TIMEOUT = p.timeout
        db.set_setting("timeout", p.timeout)
    return {"ok": True, "model": config.MODEL, "timeout": config.OLLAMA_TIMEOUT}


@router.post("/backup")
def backup(u=Depends(require_admin)):
    return {"name": make_backup(), "backups": list_backups()}


@router.delete("/errors")
def clear_errors(u=Depends(require_admin)):
    db.run("delete from app_errors")
    return {"ok": True}
