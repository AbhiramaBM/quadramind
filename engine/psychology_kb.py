import json
import re
import time
from pathlib import Path
from urllib.parse import urlparse

import config
import db

TOPICS = [
    "Cognitive psychology",
    "Behavioural psychology",
    "Emotional regulation",
    "Anxiety education",
    "Depression education",
    "Stress management",
    "Self-esteem",
    "Overthinking",
    "Cognitive distortions",
    "Sleep psychology",
    "Motivation",
    "Social psychology",
    "Relationships",
    "Mindfulness",
    "CBT",
    "DBT",
    "ACT",
    "Coping strategies",
    "Grief and emotional adjustment",
    "Personal development",
]

SEED_FILE = config.ROOT / "kb" / "psychology_kb.json"
FAKE_MARKERS = {"fake", "unknown", "tbd", "placeholder", "n/a", "none", "lorem", "asdf", "test source"}


def _slug(s):
    return re.sub(r"[^a-z0-9]+", "_", (s or "").lower()).strip("_")[:48] or "src"


def verify_source_metadata(entry):
    """Checks citation integrity without inventing references. Returns (verified_bool, note)."""
    title = str(entry.get("source_title", "")).strip()
    author = str(entry.get("author", "")).strip()
    year = str(entry.get("publication_year", "")).strip()
    url = str(entry.get("source_url", "")).strip()
    pub_type = str(entry.get("publication_type", "")).strip()
    licence = str(entry.get("licence", "")).strip()

    missing = [k for k, v in (
        ("source_title", title),
        ("author", author),
        ("publication_year", year),
        ("publication_type", pub_type),
        ("licence", licence),
    ) if not v]
    if missing:
        return False, "Missing citation fields: " + ", ".join(missing)

    combined = " ".join([title, author, url, pub_type, licence]).lower()
    if any(m in combined.split() or m == title.lower() or m == author.lower() for m in FAKE_MARKERS):
        return False, "Rejected placeholder or invalid source attribution."

    if not re.fullmatch(r"(19|20)\d{2}", year):
        return False, "Publication year must be a 4-digit year (1900-2099)."

    if url:
        if url.startswith(("http://", "https://")):
            parsed = urlparse(url)
            if not parsed.netloc or "." not in parsed.netloc:
                return False, "Source URL has an invalid host."
        elif not url.lower().startswith("bibliographic reference:"):
            return False, "Source reference must be a valid http(s) URL or start with 'Bibliographic reference:'."
    else:
        return False, "A source URL or bibliographic reference is required."

    return True, "Verified source metadata and licence attribution."


def _row_to_dict(r):
    def _jlist(raw):
        try:
            v = json.loads(raw or "[]")
            return v if isinstance(v, list) else []
        except Exception:
            return [x.strip() for x in str(raw or "").split("\n") if x.strip()]

    return {
        "knowledge_id": r["knowledge_id"],
        "topic": r["topic"],
        "subtopic": r["subtopic"],
        "concept_title": r["concept_title"],
        "detailed_explanation": r["detailed_explanation"],
        "practical_examples": _jlist(r["practical_examples"]),
        "psychological_approach": r["psychological_approach"],
        "source_title": r["source_title"],
        "author": r["author"],
        "publication_year": r["publication_year"],
        "source_url": r["source_url"],
        "publication_type": r["publication_type"],
        "licence": r["licence"],
        "keywords": r["keywords"],
        "related_concepts": _jlist(r["related_concepts"]),
        "verified": bool(r["verified"]),
        "verification_note": r["verification_note"],
        "verified_at": r["verified_at"],
        "is_builtin": bool(r["is_builtin"]),
        "created": r["created"],
        "updated": r["updated"],
    }


def _upsert_source_registry(c, entry, verified, note, now):
    sid = _slug(f"{entry['author']}_{entry['publication_year']}_{entry['source_title']}")
    status = "verified" if verified else "pending"
    c.execute(
        "insert into knowledge_sources (source_id, source_title, author, publication_year, source_url, publication_type, licence, verified_status, verification_notes, checked_at) "
        "values (?,?,?,?,?,?,?,?,?,?) on conflict(source_id) do update set source_url=excluded.source_url, publication_type=excluded.publication_type, "
        "licence=excluded.licence, verified_status=excluded.verified_status, verification_notes=excluded.verification_notes, checked_at=excluded.checked_at",
        (sid, entry["source_title"], entry["author"], str(entry["publication_year"]), entry.get("source_url", ""),
         entry["publication_type"], entry["licence"], status, note, now),
    )


def ensure_seeded():
    """Seeds the built-in curated psychology knowledge base idempotently."""
    if not SEED_FILE.exists():
        return 0
    existing = {r["knowledge_id"] for r in db.many("select knowledge_id from knowledge_entries")}
    items = json.loads(SEED_FILE.read_text(encoding="utf-8"))
    now = time.time()
    added = 0
    with db.conn() as c:
        for item in items:
            kid = item["knowledge_id"]
            if kid in existing:
                continue
            ok, note = verify_source_metadata(item)
            _upsert_source_registry(c, item, ok, note, now)
            c.execute(
                "insert into knowledge_entries (knowledge_id, topic, subtopic, concept_title, detailed_explanation, "
                "practical_examples, psychological_approach, source_title, author, publication_year, source_url, "
                "publication_type, licence, keywords, related_concepts, verified, verification_note, verified_at, is_builtin, created, updated) "
                "values (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                (
                    kid, item["topic"], item["subtopic"], item["concept_title"], item["detailed_explanation"],
                    db.dumps(item.get("practical_examples") or []), item["psychological_approach"],
                    item["source_title"], item["author"], str(item["publication_year"]), item.get("source_url", ""),
                    item["publication_type"], item["licence"], item.get("keywords", ""),
                    db.dumps(item.get("related_concepts") or []), int(ok), note, now if ok else None, 1, now, now,
                ),
            )
            added += 1
    return added


def all_entries(verified_only=False):
    ensure_seeded()
    sql = "select * from knowledge_entries" + (" where verified=1" if verified_only else "") + " order by topic, id"
    return [_row_to_dict(r) for r in db.many(sql)]


def get_entry(knowledge_id):
    ensure_seeded()
    row = db.one("select * from knowledge_entries where knowledge_id=?", (knowledge_id,))
    if not row:
        return None
    out = _row_to_dict(row)
    rel_ids = [r for r in out["related_concepts"] if isinstance(r, str)]
    if rel_ids:
        marks = ",".join("?" * len(rel_ids))
        rels = db.many(f"select knowledge_id, topic, concept_title, psychological_approach from knowledge_entries where knowledge_id in ({marks})", rel_ids)
        out["related_details"] = rels
    else:
        out["related_details"] = []
    return out


def topic_counts():
    ensure_seeded()
    rows = db.many("select topic, count(*) total, sum(verified) verified from knowledge_entries group by topic")
    by_topic = {r["topic"]: {"total": r["total"], "verified": r["verified"] or 0} for r in rows}
    out = []
    for t in TOPICS:
        c = by_topic.get(t, {"total": 0, "verified": 0})
        out.append({"topic": t, "total": c["total"], "verified": c["verified"]})
    for t, c in by_topic.items():
        if t not in TOPICS:
            out.append({"topic": t, "total": c["total"], "verified": c["verified"]})
    return out


def upsert_entry(data, is_new=True):
    ensure_seeded()
    now = time.time()
    kid = (data.get("knowledge_id") or "").strip()
    if not kid:
        kid = "psy_" + _slug(data.get("topic", "custom"))[:8] + "_" + str(int(now * 1000))[-6:]
    ok, note = verify_source_metadata(data)
    examples = data.get("practical_examples") or []
    if isinstance(examples, str):
        examples = [x.strip() for x in examples.splitlines() if x.strip()]
    related = data.get("related_concepts") or []
    if isinstance(related, str):
        related = [x.strip() for x in related.split(",") if x.strip()]

    with db.conn() as c:
        _upsert_source_registry(c, data, ok, note, now)
        if is_new:
            c.execute(
                "insert into knowledge_entries (knowledge_id, topic, subtopic, concept_title, detailed_explanation, "
                "practical_examples, psychological_approach, source_title, author, publication_year, source_url, "
                "publication_type, licence, keywords, related_concepts, verified, verification_note, verified_at, is_builtin, created, updated) "
                "values (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                (
                    kid, data["topic"].strip(), data["subtopic"].strip(), data["concept_title"].strip(),
                    data["detailed_explanation"].strip(), db.dumps(examples), data["psychological_approach"].strip(),
                    data["source_title"].strip(), data["author"].strip(), str(data["publication_year"]).strip(),
                    data.get("source_url", "").strip(), data["publication_type"].strip(), data["licence"].strip(),
                    data.get("keywords", "").strip(), db.dumps(related), int(ok), note, now if ok else None, 0, now, now,
                ),
            )
        else:
            c.execute(
                "update knowledge_entries set topic=?, subtopic=?, concept_title=?, detailed_explanation=?, "
                "practical_examples=?, psychological_approach=?, source_title=?, author=?, publication_year=?, source_url=?, "
                "publication_type=?, licence=?, keywords=?, related_concepts=?, verified=?, verification_note=?, verified_at=?, updated=? "
                "where knowledge_id=?",
                (
                    data["topic"].strip(), data["subtopic"].strip(), data["concept_title"].strip(),
                    data["detailed_explanation"].strip(), db.dumps(examples), data["psychological_approach"].strip(),
                    data["source_title"].strip(), data["author"].strip(), str(data["publication_year"]).strip(),
                    data.get("source_url", "").strip(), data["publication_type"].strip(), data["licence"].strip(),
                    data.get("keywords", "").strip(), db.dumps(related), int(ok), note, now if ok else None, now, kid,
                ),
            )
    return get_entry(kid)


def delete_entry(knowledge_id):
    with db.conn() as c:
        cur = c.execute("delete from knowledge_entries where knowledge_id=?", (knowledge_id,))
        return cur.rowcount > 0


def verify_entry(knowledge_id, force_status=None, custom_note=""):
    entry = get_entry(knowledge_id)
    if not entry:
        return None
    ok, auto_note = verify_source_metadata(entry)
    if force_status == "rejected":
        ok = False
        note = custom_note.strip() or "Marked unverified by administrator."
    elif force_status == "verified" and ok:
        note = custom_note.strip() or auto_note
    else:
        note = custom_note.strip() or auto_note
    now = time.time()
    with db.conn() as c:
        _upsert_source_registry(c, entry, ok, note, now)
        c.execute("update knowledge_entries set verified=?, verification_note=?, verified_at=?, updated=? where knowledge_id=?",
                  (int(ok), note, now if ok else None, now, knowledge_id))
    return get_entry(knowledge_id)


def list_sources():
    ensure_seeded()
    return db.many("select * from knowledge_sources order by verified_status desc, source_title")
