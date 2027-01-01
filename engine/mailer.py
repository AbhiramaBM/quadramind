"""Email delivery for password recovery and email verification.

Supports two honest modes configured via QM_MAIL_MODE:
- "smtp": sends real email through the configured SMTP server (never fakes success on error).
- "dev_outbox": saves outbound messages to data/dev_emails.json for local development/testing.
"""
import json
import smtplib
import time
from email.message import EmailMessage

from fastapi import HTTPException

import config


class MailDeliveryError(Exception):
    pass


def outbox_path():
    config.DATA_DIR.mkdir(parents=True, exist_ok=True)
    return config.DATA_DIR / "dev_emails.json"


def read_dev_outbox():
    p = outbox_path()
    if not p.exists():
        return []
    try:
        data = json.loads(p.read_text(encoding="utf-8"))
        return data if isinstance(data, list) else []
    except Exception:
        return []


def clear_dev_outbox():
    p = outbox_path()
    if p.exists():
        p.unlink()


def status():
    return {
        "mode": config.MAIL_MODE,
        "smtp_configured": bool(config.SMTP_HOST and config.SMTP_FROM),
    }


def send_mail(to_email, subject, text_body):
    mode = config.MAIL_MODE
    if mode == "dev_outbox":
        items = read_dev_outbox()
        items.insert(0, {
            "to": to_email,
            "from": config.SMTP_FROM,
            "subject": subject,
            "body": text_body,
            "created": time.time(),
            "mode": "dev_outbox",
        })
        outbox_path().write_text(json.dumps(items[:50], ensure_ascii=False, indent=2), encoding="utf-8")
        return {"delivered": False, "mode": "dev_outbox", "note": "Saved to local development mailbox (QM_MAIL_MODE=dev_outbox)."}

    if mode != "smtp":
        raise MailDeliveryError(f"Unsupported QM_MAIL_MODE: {mode}")
    if not config.SMTP_HOST:
        raise MailDeliveryError("SMTP is enabled (QM_MAIL_MODE=smtp) but QM_SMTP_HOST is not configured.")

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = config.SMTP_FROM
    msg["To"] = to_email
    msg.set_content(text_body)

    try:
        with smtplib.SMTP(config.SMTP_HOST, config.SMTP_PORT, timeout=10) as s:
            if config.SMTP_TLS:
                s.starttls()
            if config.SMTP_USER:
                s.login(config.SMTP_USER, config.SMTP_PASSWORD)
            s.send_message(msg)
        return {"delivered": True, "mode": "smtp", "note": "Sent via SMTP."}
    except Exception as e:
        raise MailDeliveryError(f"SMTP delivery failed ({type(e).__name__}).")
