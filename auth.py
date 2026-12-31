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
        "id": u["id"], "email": u["email"], "name": u["name"], "language": u["language"],
        "save_chats": bool(u["save_chats"]), "save_reports": bool(u["save_reports"]),
        "read_aloud": bool(u["read_aloud"]), "consent_version": u["consent_version"],
        "is_admin": bool(u["is_admin"]), "interests": [x for x in u["interests"].split(",") if x],
        "reminder_time": u["reminder_time"], "voice_rate": u["voice_rate"], "voice_name": u["voice_name"],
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
