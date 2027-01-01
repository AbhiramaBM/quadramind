import time
from collections import defaultdict, deque

from fastapi import HTTPException

_hits = defaultdict(deque)

# name: (max calls, window seconds). In memory, per user/host, reset on restart.
LIMITS = {
    "login": (8, 600),
    "register": (10, 3600),
    "forgot": (6, 900),
    "reset": (8, 900),
    "verify": (8, 900),
    "chat": (40, 60),
    "assess_answer": (40, 60),
    "report": (6, 600),
    "stt": (30, 60),
    "journal_ai": (8, 600),
    "selfcare_log": (60, 600),
}


def check(name, key):
    limit, window = LIMITS[name]
    q = _hits[(name, key)]
    now = time.time()
    while q and now - q[0] > window:
        q.popleft()
    if len(q) >= limit:
        wait = int(window - (now - q[0])) + 1
        span = f"{round(wait / 60)} minutes" if wait >= 90 else f"{wait} seconds"
        raise HTTPException(429, f"That is happening too often. Please wait about {span} and try again.")
    q.append(now)


def reset():
    _hits.clear()
