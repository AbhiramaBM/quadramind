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

OLLAMA_URL = os.environ.get("QM_OLLAMA_URL", "http://127.0.0.1:11434")
MODEL = os.environ.get("QM_MODEL", "gemma3:4b")
WHISPER_MODEL = os.environ.get("QM_WHISPER_MODEL", "small")

SESSION_DAYS = 14
COOKIE_SECURE = os.environ.get("QM_COOKIE_SECURE") == "1"
CONSENT_VERSION = "2026-12"

# assessment question limits
MIN_QUESTIONS = 5
MAX_QUESTIONS = 12

VERSION = "5.0.0"
OLLAMA_TIMEOUT = float(os.environ.get("QM_OLLAMA_TIMEOUT", "300"))
NUM_CTX = int(os.environ.get("QM_NUM_CTX", "6144"))
BACKUP_KEEP = 10
