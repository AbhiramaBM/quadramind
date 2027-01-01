import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def _load_env_file():
    """Reads KEY=value lines from .env next to this file. Real environment variables win."""
    f = ROOT / ".env"
    if not f.exists():
        return
    for line in f.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            k, v = line.split("=", 1)
            os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


_load_env_file()
DATA_DIR = Path(os.environ.get("QM_DATA_DIR", ROOT / "data"))

VERSION = "5.0.0"
APP_URL = os.environ.get("QM_APP_URL", "http://127.0.0.1:8000").rstrip("/")

# Optional provider-independent hosted LLM adapter (disabled by default; retrieval mode runs without any key)
LLM_PROVIDER = os.environ.get("QM_LLM_PROVIDER", "").strip().lower()
LLM_BASE_URL = os.environ.get("QM_LLM_BASE_URL", "").strip().rstrip("/")
LLM_API_KEY = os.environ.get("QM_LLM_API_KEY", "").strip()
LLM_MODEL = os.environ.get("QM_LLM_MODEL", "").strip()
LLM_TIMEOUT = float(os.environ.get("QM_LLM_TIMEOUT", "30"))

# Optional hosted embedding endpoint (hybrid BM25 + TF-IDF runs locally when unset)
EMBED_BASE_URL = os.environ.get("QM_EMBED_BASE_URL", "").strip().rstrip("/")
EMBED_API_KEY = os.environ.get("QM_EMBED_API_KEY", "").strip()
EMBED_MODEL = os.environ.get("QM_EMBED_MODEL", "").strip()

# Speech recognition (optional local faster-whisper)
WHISPER_MODEL = os.environ.get("QM_WHISPER_MODEL", "small")

# Auth & session security
SESSION_DAYS = 14
COOKIE_SECURE = os.environ.get("QM_COOKIE_SECURE") == "1"
CONSENT_VERSION = "2026-12"
RESET_TOKEN_MINUTES = int(os.environ.get("QM_RESET_TOKEN_MINUTES", "30"))
VERIFY_TOKEN_HOURS = int(os.environ.get("QM_VERIFY_TOKEN_HOURS", "24"))

# Configurable SMTP / local development email testing ("smtp" or "dev_outbox")
MAIL_MODE = os.environ.get("QM_MAIL_MODE", "dev_outbox").strip().lower()
SMTP_HOST = os.environ.get("QM_SMTP_HOST", "").strip()
SMTP_PORT = int(os.environ.get("QM_SMTP_PORT", "587"))
SMTP_USER = os.environ.get("QM_SMTP_USER", "").strip()
SMTP_PASSWORD = os.environ.get("QM_SMTP_PASSWORD", "").strip()
SMTP_FROM = os.environ.get("QM_SMTP_FROM", "noreply@quadraminds.local").strip()
SMTP_TLS = os.environ.get("QM_SMTP_TLS", "1") == "1"

# Assessment question limits & backups
MIN_QUESTIONS = 5
MAX_QUESTIONS = 12
BACKUP_KEEP = 10
