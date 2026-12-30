import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent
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
