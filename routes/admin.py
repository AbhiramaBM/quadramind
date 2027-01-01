import shutil
import time
from datetime import datetime

from fastapi import APIRouter, Depends

import config
import db
from ai import llm_adapter
from auth import require_admin
from engine import mailer, psychology_kb, retrieval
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


def _dir_size(p):
    return sum(f.stat().st_size for f in p.rglob("*") if f.is_file())


@router.get("/diagnostics")
def diagnostics(u=Depends(require_admin)):
    psychology_kb.ensure_seeded()
    try:
        with db.conn() as c:
            check = c.execute("pragma quick_check").fetchone()[0]
        db_ok = check == "ok"
    except Exception:
        db_ok, check = False, "could not open"
    tables = ("users", "threads", "messages", "assessments", "reports", "moods", "journal", "selfcare_log", "knowledge_entries")
    counts = {t: db.one(f"select count(*) n from {t}")["n"] for t in tables}
    kb_verified = db.one("select count(*) n from knowledge_entries where verified=1")["n"]
    usage = shutil.disk_usage(config.DATA_DIR)
    return {
        "backend": {"status": "running", "version": config.VERSION},
        "database": {"ok": db_ok, "detail": check, "size": db.path().stat().st_size, "rows": counts},
        "knowledge_base": {
            "entries": counts["knowledge_entries"],
            "verified_entries": kb_verified,
            "topics": len(psychology_kb.TOPICS),
            "sources": db.one("select count(*) n from knowledge_sources")["n"],
            "embeddings_configured": retrieval.embeddings_configured(),
        },
        "llm": llm_adapter.status(),
        "mail": mailer.status(),
        "speech": {"local_stt": voice.available(), "whisper_model": config.WHISPER_MODEL},
        "storage": {"data_folder": _dir_size(config.DATA_DIR), "disk_free": usage.free},
        "backups": list_backups(),
        "errors": db.many("select ts, where_, kind, note from app_errors order by id desc limit 30"),
    }


@router.post("/backup")
def backup(u=Depends(require_admin)):
    return {"name": make_backup(), "backups": list_backups()}


@router.delete("/errors")
def clear_errors(u=Depends(require_admin)):
    db.run("delete from app_errors")
    return {"ok": True}
