import hashlib
import hmac
import os
import re
import secrets
import time

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field

import config
import db
import ratelimit
from engine import mailer

router = APIRouter(prefix="/api/auth")
COOKIE = "qm_session"
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def hash_pw(pw):
    salt = os.urandom(16)
    n, r, p = 2**14, 8, 1
    h = hashlib.scrypt(pw.encode(), salt=salt, n=n, r=r, p=p, dklen=32)
    return f"scrypt${n}${r}${p}${salt.hex()}${h.hex()}"


def check_pw(pw, stored):
    try:
        _, n, r, p, salt, h = stored.split("$")
        test = hashlib.scrypt(pw.encode(), salt=bytes.fromhex(salt), n=int(n), r=int(r), p=int(p), dklen=32)
        return hmac.compare_digest(test.hex(), h)
    except Exception:
        return False


_DUMMY = hash_pw("not-a-real-password")


def _token_hash(tok):
    return hashlib.sha256(tok.encode()).hexdigest()


def start_session(resp, user_id):
    tok = secrets.token_urlsafe(32)
    now = time.time()
    exp = now + config.SESSION_DAYS * 86400
    db.run("insert into auth_sessions values (?,?,?,?)", (_token_hash(tok), user_id, now, exp))
    resp.set_cookie(COOKIE, tok, max_age=config.SESSION_DAYS * 86400, httponly=True,
                    samesite="lax", secure=config.COOKIE_SECURE, path="/")


def current_user(request: Request):
    tok = request.cookies.get(COOKIE)
    if tok:
        row = db.one(
            "select u.* from auth_sessions s join users u on u.id = s.user_id where s.token_hash=? and s.expires>?",
            (_token_hash(tok), time.time()),
        )
        if row:
            return row
    raise HTTPException(401, "Please sign in.")


def public(u):
    return {
        "id": u["id"],
        "email": u["email"],
        "name": u["name"],
        "language": u["language"],
        "save_chats": bool(u["save_chats"]),
        "save_reports": bool(u["save_reports"]),
        "read_aloud": bool(u["read_aloud"]),
        "consent_version": u["consent_version"],
        "is_admin": bool(u["is_admin"]),
        "email_verified": bool(u.get("email_verified", 0)),
        "interests": [x for x in u["interests"].split(",") if x],
        "reminder_time": u["reminder_time"],
        "voice_rate": u["voice_rate"],
        "voice_name": u["voice_name"],
    }


def require_admin(u=Depends(current_user)):
    if not u["is_admin"]:
        raise HTTPException(403, "Only the person who runs this computer can open that page.")
    return u


class RegisterIn(BaseModel):
    email: str = Field(max_length=200)
    password: str = Field(min_length=8, max_length=200)
    name: str = Field(default="", max_length=60)
    consent: bool
    save_chats: bool = True
    save_reports: bool = True


class LoginIn(BaseModel):
    email: str = Field(max_length=200)
    password: str = Field(max_length=200)


class ForgotIn(BaseModel):
    email: str = Field(max_length=200)


class ResetIn(BaseModel):
    token: str = Field(min_length=16, max_length=200)
    password: str = Field(min_length=8, max_length=200)


class VerifyIn(BaseModel):
    token: str = Field(min_length=16, max_length=200)


def _issue_token(user_id, purpose, ttl_seconds):
    raw = secrets.token_urlsafe(32)
    now = time.time()
    db.run(
        "insert into auth_tokens (token_hash, user_id, purpose, created, expires, used_at) values (?,?,?,?,?,NULL)",
        (_token_hash(raw), user_id, purpose, now, now + ttl_seconds),
    )
    return raw


@router.post("/register")
def register(p: RegisterIn, request: Request, resp: Response):
    ratelimit.check("register", request.client.host if request.client else "")
    email = p.email.strip().lower()
    if not EMAIL_RE.match(email):
        raise HTTPException(400, "That email address does not look right.")
    if not p.consent:
        raise HTTPException(400, "Please accept the privacy terms to create an account.")
    if db.one("select id from users where email=?", (email,)):
        raise HTTPException(409, "An account with that email already exists.")
    now = time.time()
    uid = db.run(
        "insert into users (email, pw_hash, name, created, consent_version, consent_at, save_chats, save_reports) values (?,?,?,?,?,?,?,?)",
        (email, hash_pw(p.password), p.name.strip(), now, config.CONSENT_VERSION, now, int(p.save_chats), int(p.save_reports)),
    )
    db.run("update users set is_admin=1 where id=? and not exists (select 1 from users where is_admin=1)", (uid,))
    start_session(resp, uid)
    return public(db.one("select * from users where id=?", (uid,)))


@router.post("/login")
def login(p: LoginIn, request: Request, resp: Response):
    email = p.email.strip().lower()
    ratelimit.check("login", f"{email}|{request.client.host if request.client else ''}")
    u = db.one("select * from users where email=?", (email,))
    ok = check_pw(p.password, u["pw_hash"] if u else _DUMMY)
    if not (u and ok):
        raise HTTPException(401, "Email or password is not right.")
    start_session(resp, u["id"])
    return public(u)


@router.post("/logout")
def logout(request: Request, resp: Response):
    tok = request.cookies.get(COOKIE)
    if tok:
        db.run("delete from auth_sessions where token_hash=?", (_token_hash(tok),))
    resp.delete_cookie(COOKIE, path="/")
    return {"ok": True}


@router.get("/me")
def me(u=Depends(current_user)):
    return public(u)


@router.post("/forgot-password")
def forgot_password(p: ForgotIn, request: Request):
    email = p.email.strip().lower()
    ratelimit.check("forgot", f"{email}|{request.client.host if request.client else ''}")
    if not EMAIL_RE.match(email):
        raise HTTPException(400, "Enter a valid email address.")
    u = db.one("select id, email, name from users where email=?", (email,))
    delivery = {"mode": config.MAIL_MODE, "delivered": False}
    if u:
        tok = _issue_token(u["id"], "reset", config.RESET_TOKEN_MINUTES * 60)
        link = f"{config.APP_URL}/#/reset-password?token={tok}"
        body = (
            f"Hello {u['name'] or 'there'},\n\n"
            f"Use this token or link within {config.RESET_TOKEN_MINUTES} minutes to reset your QuadraMinds password:\n\n"
            f"Reset link: {link}\nReset token: {tok}\n\n"
            "If you did not ask for this, you can ignore this message."
        )
        try:
            delivery = mailer.send_mail(u["email"], "QuadraMinds password reset", body)
        except mailer.MailDeliveryError as e:
            db.log_error("auth_mail", "smtp_error", str(e))
            raise HTTPException(503, str(e))
    return {
        "ok": True,
        "mail_mode": delivery["mode"],
        "message": (
            "If an account exists for that email, a reset link was saved to the local development mailbox (QM_MAIL_MODE=dev_outbox)."
            if delivery["mode"] == "dev_outbox"
            else "If an account exists for that email, a password reset link has been sent."
        ),
    }


@router.post("/reset-password")
def reset_password(p: ResetIn, request: Request):
    ratelimit.check("reset", request.client.host if request.client else "")
    th = _token_hash(p.token.strip())
    now = time.time()
    with db.conn() as c:
        row = c.execute(
            "select token_hash, user_id, expires, used_at from auth_tokens where token_hash=? and purpose='reset'",
            (th,),
        ).fetchone()
        if not row or row["used_at"] is not None or row["expires"] <= now:
            raise HTTPException(400, "This reset token is invalid or has expired.")
        c.execute("update users set pw_hash=? where id=?", (hash_pw(p.password), row["user_id"]))
        c.execute("update auth_tokens set used_at=? where token_hash=?", (now, th))
        c.execute("delete from auth_sessions where user_id=?", (row["user_id"],))
    return {"ok": True, "message": "Password updated. Sign in with your new password."}


@router.post("/send-verification")
def send_verification(request: Request, u=Depends(current_user)):
    ratelimit.check("verify", u["id"])
    if u.get("email_verified"):
        return {"ok": True, "already_verified": True, "mail_mode": config.MAIL_MODE}
    tok = _issue_token(u["id"], "verify", config.VERIFY_TOKEN_HOURS * 3600)
    link = f"{config.APP_URL}/#/verify-email?token={tok}"
    body = (
        f"Hello {u['name'] or 'there'},\n\n"
        f"Verify your QuadraMinds email within {config.VERIFY_TOKEN_HOURS} hours:\n\n"
        f"Verification link: {link}\nVerification token: {tok}\n"
    )
    try:
        delivery = mailer.send_mail(u["email"], "Verify your QuadraMinds email", body)
    except mailer.MailDeliveryError as e:
        db.log_error("auth_mail", "smtp_error", str(e))
        raise HTTPException(503, str(e))
    return {"ok": True, "mail_mode": delivery["mode"], "delivered": delivery["delivered"], "note": delivery["note"]}


@router.post("/verify-email")
def verify_email(p: VerifyIn, request: Request):
    ratelimit.check("verify", request.client.host if request.client else "")
    th = _token_hash(p.token.strip())
    now = time.time()
    with db.conn() as c:
        row = c.execute(
            "select token_hash, user_id, expires, used_at from auth_tokens where token_hash=? and purpose='verify'",
            (th,),
        ).fetchone()
        if not row or row["used_at"] is not None or row["expires"] <= now:
            raise HTTPException(400, "This verification token is invalid or has expired.")
        c.execute("update users set email_verified=1 where id=?", (row["user_id"],))
        c.execute("update auth_tokens set used_at=? where token_hash=?", (now, th))
    return {"ok": True}


@router.get("/dev-mailbox")
def dev_mailbox():
    if config.MAIL_MODE != "dev_outbox":
        raise HTTPException(404, "Development mailbox is only available when QM_MAIL_MODE=dev_outbox.")
    return {"mode": config.MAIL_MODE, "items": mailer.read_dev_outbox()}
