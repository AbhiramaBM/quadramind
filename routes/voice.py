import os
import tempfile

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool

import config
import db
import ratelimit
from auth import current_user

router = APIRouter(prefix="/api/voice")
_model = None


def available():
    try:
        import faster_whisper  # noqa: F401
        return True
    except ImportError:
        return False


def transcribe(path, lang):
    global _model
    if _model is None:
        from faster_whisper import WhisperModel
        _model = WhisperModel(config.WHISPER_MODEL, device="cpu", compute_type="int8")
    segs, info = _model.transcribe(path, language=lang or None, vad_filter=True, beam_size=5)
    return " ".join(s.text.strip() for s in segs).strip(), info.language


@router.get("/status")
def status(u=Depends(current_user)):
    return {"stt": available(), "model": config.WHISPER_MODEL}


@router.post("/stt")
async def stt(audio: UploadFile = File(...), lang: str = Form(default=""), u=Depends(current_user)):
    ratelimit.check("stt", u["id"])
    if not available():
        raise HTTPException(501, "Local speech recognition is not installed. Run: pip install faster-whisper")
    data = await audio.read()
    if len(data) > 25 * 1024 * 1024:
        raise HTTPException(413, "That recording is too long. Try a shorter one.")
    if not data:
        raise HTTPException(400, "The recording was empty.")
    suffix = ".webm" if "webm" in (audio.content_type or "") else ".ogg" if "ogg" in (audio.content_type or "") else ".wav" if "wav" in (audio.content_type or "") else ".mp4"
    fd, tmp = tempfile.mkstemp(suffix=suffix)
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(data)
        try:
            text, detected = await run_in_threadpool(transcribe, tmp, lang if lang in ("en", "hi", "kn", "ta", "te", "ml") else None)
        except Exception as e:
            db.log_error("stt", type(e).__name__)
            raise HTTPException(500, "Could not transcribe that recording. The speech model may still be downloading, check the server window.")
    finally:
        try:
            os.unlink(tmp)
        except OSError:
            pass
    return {"text": text, "language": detected}
