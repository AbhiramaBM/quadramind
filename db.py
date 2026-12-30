import json
import sqlite3
import time
from contextlib import contextmanager

import config

SCHEMA = """
create table if not exists users (
  id integer primary key,
  email text not null unique,
  pw_hash text not null,
  name text not null default '',
  language text not null default 'auto',
  created real not null,
  consent_version text not null,
  consent_at real not null,
  save_chats integer not null default 1,
  save_reports integer not null default 1,
  read_aloud integer not null default 0
);
create table if not exists auth_sessions (
  token_hash text primary key,
  user_id integer not null references users(id) on delete cascade,
  created real not null,
  expires real not null
);
create table if not exists threads (
  id integer primary key,
  user_id integer not null references users(id) on delete cascade,
  title text not null default 'New chat',
  created real not null,
  updated real not null
);
create table if not exists messages (
  id integer primary key,
  thread_id integer not null references threads(id) on delete cascade,
  role text not null,
  content text not null,
  created real not null
);
create table if not exists assessments (
  id integer primary key,
  user_id integer not null references users(id) on delete cascade,
  created real not null,
  updated real not null,
  status text not null,
  state text not null
);
create table if not exists reports (
  id integer primary key,
  user_id integer not null references users(id) on delete cascade,
  assessment_id integer,
  created real not null,
  title text not null,
  content text not null
);
create table if not exists moods (
  id integer primary key,
  user_id integer not null references users(id) on delete cascade,
  day text not null,
  mood integer not null,
  energy integer,
  sleep integer,
  tags text not null default '',
  note text not null default '',
  unique (user_id, day)
);
create table if not exists journal (
  id integer primary key,
  user_id integer not null references users(id) on delete cascade,
  created real not null,
  updated real not null,
  title text not null default '',
  body text not null,
  mood integer
);
"""


def path():
    config.DATA_DIR.mkdir(parents=True, exist_ok=True)
    return config.DATA_DIR / "quadraminds.db"


@contextmanager
def conn():
    c = sqlite3.connect(path(), timeout=10)
    c.row_factory = sqlite3.Row
    c.execute("pragma foreign_keys = on")
    try:
        yield c
        c.commit()
    finally:
        c.close()


def init():
    with conn() as c:
        c.execute("pragma journal_mode = wal")
        c.executescript(SCHEMA)
        c.execute("delete from auth_sessions where expires < ?", (time.time(),))


def one(sql, args=()):
    with conn() as c:
        row = c.execute(sql, args).fetchone()
    return dict(row) if row else None


def many(sql, args=()):
    with conn() as c:
        return [dict(r) for r in c.execute(sql, args).fetchall()]


def run(sql, args=()):
    with conn() as c:
        cur = c.execute(sql, args)
        return cur.lastrowid


def dumps(x):
    return json.dumps(x, ensure_ascii=False)
