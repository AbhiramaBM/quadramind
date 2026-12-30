import json
import math
import re
from collections import Counter
from pathlib import Path

KB_DIR = Path(__file__).resolve().parent.parent / "kb"


def _load(name):
    with open(KB_DIR / name, encoding="utf-8") as f:
        return json.load(f)


SOURCES = _load("sources.json")
SCALES = _load("scales.json")
CONCEPTS = _load("concepts.json")
HELPLINES = _load("helplines.json")

BY_ID = {c["id"]: c for c in CONCEPTS}


def cite(source_id, locator):
    src = SOURCES[source_id]
    return {
        "source_id": source_id,
        "book_title": src["book_title"],
        "authors": src["authors"],
        "section_or_scale": locator,
        "edition_or_year": src["edition_or_year"],
    }


def passage(concept_id):
    c = BY_ID.get(concept_id)
    if c is None:
        return None
    return {
        "kind": "retrieved",
        "id": c["id"],
        "title": c["title"],
        "text": c["text"],
        "source": cite(c["source"], c["locator"]),
    }


def unavailable(point):
    return {
        "kind": "unavailable",
        "title": point,
        "text": f"Verified reference data is not available for this point ({point}), so nothing is claimed here.",
        "source": None,
    }


def _tokens(s):
    return re.findall(r"[a-z0-9]+", s.lower().replace("'", ""))


# small BM25 index over the concept passages
_docs = [(c["id"], _tokens(f"{c['title']} {c['text']} {c['tags']}")) for c in CONCEPTS]
_avg_len = sum(len(t) for _, t in _docs) / len(_docs)
_df = Counter()
for _, toks in _docs:
    for w in set(toks):
        _df[w] += 1


def _bm25(query_toks, doc_toks, k1=1.4, b=0.75):
    tf = Counter(doc_toks)
    score = 0.0
    n = len(_docs)
    for w in query_toks:
        if w not in tf:
            continue
        idf = math.log(1 + (n - _df[w] + 0.5) / (_df[w] + 0.5))
        denom = tf[w] + k1 * (1 - b + b * len(doc_toks) / _avg_len)
        score += idf * tf[w] * (k1 + 1) / denom
    return score


def retrieve(query, domain=None, kinds=None, k=3, min_score=1.0):
    q = _tokens(query)
    hits = []
    for cid, toks in _docs:
        c = BY_ID[cid]
        if kinds and c["kind"] not in kinds:
            continue
        if domain and domain not in c["domain"].split():
            continue
        s = _bm25(q, toks)
        if s >= min_score:
            hits.append((s, cid))
    hits.sort(reverse=True)
    return [passage(cid) for _, cid in hits[:k]]
