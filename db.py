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


SCHEMA_V5 = """
create table if not exists app_settings (key text primary key, value text not null);
create table if not exists app_errors (
  id integer primary key,
  ts real not null,
  where_ text not null,
  kind text not null,
  note text not null default ''
);
create table if not exists selfcare_log (
  id integer primary key,
  user_id integer not null references users(id) on delete cascade,
  activity_id text not null,
  done_at real not null,
  note text not null default ''
);
create index if not exists ix_messages_thread on messages(thread_id, id);
create index if not exists ix_threads_user on threads(user_id, updated);
create index if not exists ix_journal_user on journal(user_id, created);
create index if not exists ix_reports_user on reports(user_id, created);
create index if not exists ix_assess_user on assessments(user_id, updated);
create index if not exists ix_selfcare_user on selfcare_log(user_id, done_at);
create index if not exists ix_sessions_user on auth_sessions(user_id);
"""

# columns added after the first release: (table, column, definition)
NEW_COLUMNS = [
    ("users", "is_admin", "integer not null default 0"),
    ("users", "interests", "text not null default ''"),
    ("users", "reminder_time", "text not null default ''"),
    ("users", "voice_rate", "real not null default 1.0"),
    ("users", "voice_name", "text not null default ''"),
    ("threads", "mode", "text not null default 'general'"),
    ("messages", "emotion", "text not null default ''"),
    ("messages", "sentiment", "real"),
    ("messages", "intent", "text not null default ''"),
    ("moods", "intensity", "integer"),
    ("journal", "tags", "text not null default ''"),
    ("journal", "private", "integer not null default 0"),
]


def _migrate(c):
    for table, col, ddl in NEW_COLUMNS:
        have = {r["name"] for r in c.execute(f"pragma table_info({table})")}
        if col not in have:
            c.execute(f"alter table {table} add column {col} {ddl}")
    # the first account on a fresh install runs the computer, so it is the local administrator
    if not c.execute("select 1 from users where is_admin=1").fetchone():
        c.execute("update users set is_admin=1 where id=(select min(id) from users)")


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
        c.executescript(SCHEMA_V5)
        _migrate(c)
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


def backup_to(dest):
    # sqlite's own online backup, safe while the app is running
    src = sqlite3.connect(path())
    try:
        out = sqlite3.connect(dest)
        try:
            src.backup(out)
        finally:
            out.close()
    finally:
        src.close()


def log_error(where, kind, note=""):
    # never pass user text in here
    try:
        run("insert into app_errors (ts, where_, kind, note) values (?,?,?,?)", (time.time(), where[:80], kind[:80], note[:200]))
        run("delete from app_errors where id not in (select id from app_errors order by id desc limit 200)")
    except Exception:
        pass


def get_setting(key, default=None):
    row = one("select value from app_settings where key=?", (key,))
    return row["value"] if row else default


def set_setting(key, value):
    run("insert into app_settings (key, value) values (?,?) on conflict(key) do update set value=excluded.value", (key, str(value)))
