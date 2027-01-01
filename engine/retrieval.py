"""Hybrid Psychology Knowledge Retrieval Engine (100% local, zero external AI APIs).

Combines:
1. Text preprocessing & lightweight normalization/stemming
2. Keyword extraction
3. Field-weighted BM25 scoring
4. Pure-Python TF-IDF (unigram + bigram) cosine similarity
5. Synonym & semantic-cue expansion across psychology concepts
6. Hybrid ranking & topic/keyword boosting
"""
import math
import re
from collections import Counter

from engine import psychology_kb

STOPWORDS = {
    "a", "an", "and", "are", "as", "at", "be", "been", "being", "but", "by", "can", "could", "did", "do",
    "does", "doing", "for", "from", "had", "has", "have", "having", "he", "her", "here", "him", "his", "how",
    "i", "if", "in", "into", "is", "it", "its", "just", "me", "more", "most", "my", "no", "not", "of", "on",
    "or", "our", "out", "over", "really", "she", "should", "so", "some", "such", "than", "that", "the",
    "their", "them", "then", "there", "these", "they", "this", "those", "to", "too", "up", "very", "was",
    "we", "were", "what", "when", "where", "which", "who", "why", "will", "with", "would", "you", "your",
    "im", "ive", "dont", "cant", "feel", "feeling", "keep", "everything", "always", "getting", "lot",
}

SYNONYMS = {
    "overthink": ["rumination", "worry", "loop", "spiral", "overthinking", "thoughts"],
    "overthinking": ["rumination", "worry", "loop", "spiral", "overthink", "thoughts"],
    "rumination": ["overthinking", "replay", "worry", "loop"],
    "anxious": ["anxiety", "worry", "panic", "nervous", "fear"],
    "anxiety": ["anxious", "worry", "panic", "nervous", "alarm"],
    "panic": ["anxiety", "acute", "breathing", "distress", "calm"],
    "sad": ["depression", "low", "mood", "hopeless", "grief"],
    "depressed": ["depression", "low", "mood", "anhedonia", "withdrawal"],
    "stress": ["stressed", "overload", "pressure", "burnout", "demands"],
    "stressed": ["stress", "overload", "pressure", "burnout", "demands"],
    "burnout": ["stress", "exhausted", "overwhelmed", "recovery"],
    "sleep": ["insomnia", "awake", "tired", "circadian", "bed"],
    "insomnia": ["sleep", "awake", "stimulus", "circadian"],
    "procrastinate": ["avoidance", "motivation", "habits", "plan"],
    "procrastination": ["avoidance", "motivation", "habits", "action"],
    "lonely": ["loneliness", "belonging", "social", "connection"],
    "confident": ["self-esteem", "confidence", "worth", "compassion"],
    "confidence": ["self-esteem", "self-worth", "compassion"],
    "exam": ["academic", "stress", "focus", "working", "memory"],
    "exams": ["academic", "stress", "focus", "overthinking"],
    "angry": ["anger", "emotion", "regulation", "stop", "urge"],
    "grief": ["loss", "bereavement", "adjustment", "mourning"],
    "breakup": ["grief", "loss", "attachment", "relationships"],
    # Romanized Hindi/Kannada cues mapped to core psychology concepts
    "chinta": ["anxiety", "worry", "overthinking"],
    "chinte": ["anxiety", "worry", "overthinking"],
    "pareshan": ["stress", "overwhelmed", "coping"],
    "ottada": ["stress", "pressure", "recovery"],
    "nidde": ["sleep", "insomnia", "rest"],
    "neend": ["sleep", "insomnia", "rest"],
    "akela": ["loneliness", "belonging", "connection"],
    "gussa": ["anger", "regulation", "mindfulness"],
    "udaas": ["sadness", "depression", "low", "mood"],
}

_TOKEN_RE = re.compile(r"[a-z0-9]+")


def stem(w):
    if len(w) <= 3:
        return w
    for suf in ("ingly", "edly", "iness", "ation", "ments", "ment", "ness", "ing", "ied", "ies", "ed", "es", "s"):
        if len(w) > len(suf) + 2 and w.endswith(suf):
            if suf in ("ied", "ies"):
                return w[:-len(suf)] + "y"
            return w[:-len(suf)]
    return w


def preprocess(text, expand=False):
    raw = _TOKEN_RE.findall((text or "").lower())
    toks = [stem(w) for w in raw if w not in STOPWORDS and len(w) > 1]
    if expand:
        extra = []
        for w in raw:
            for syn in SYNONYMS.get(w, ()):
                s = stem(syn)
                if s not in toks and s not in extra:
                    extra.append(s)
        toks.extend(extra)
    return toks


def bigrams(toks):
    return [f"{toks[i]}_{toks[i + 1]}" for i in range(len(toks) - 1)]


def extract_keywords(text, top_n=8):
    raw = [w for w in _TOKEN_RE.findall((text or "").lower()) if w not in STOPWORDS and len(w) > 2]
    counts = Counter(raw)
    return [w for w, _ in counts.most_common(top_n)]


def _doc_text(entry):
    examples = " ".join(entry.get("practical_examples") or [])
    return " ".join([
        (entry["topic"] + " ") * 3,
        (entry["subtopic"] + " ") * 2,
        (entry["concept_title"] + " ") * 3,
        (entry.get("keywords", "") + " ") * 2,
        entry.get("psychological_approach", ""),
        entry["detailed_explanation"],
        examples,
    ])


def _build_index(entries):
    docs = []
    df_uni = Counter()
    df_bi = Counter()
    for e in entries:
        uni = preprocess(_doc_text(e))
        bi = bigrams(uni)
        docs.append((e, uni, bi, Counter(uni), Counter(bi)))
        for w in set(uni):
            df_uni[w] += 1
        for b in set(bi):
            df_bi[b] += 1
    n = max(1, len(docs))
    avg_len = sum(len(d[1]) for d in docs) / n
    return docs, df_uni, df_bi, avg_len, n


def search(query, topic=None, approach=None, verified_only=False, top_k=5):
    """Hybrid BM25 + TF-IDF + keyword/topic retrieval."""
    entries = psychology_kb.all_entries(verified_only=verified_only)
    if topic:
        entries = [e for e in entries if e["topic"].lower() == topic.lower()]
    if approach:
        entries = [e for e in entries if approach.lower() in e["psychological_approach"].lower()]
    if not entries:
        return []
    if not (query or "").strip():
        return [{**e, "score": 1.0, "matched_terms": []} for e in entries[:top_k]]

    docs, df_uni, df_bi, avg_len, n = _build_index(entries)
    q_uni = preprocess(query, expand=True)
    if not q_uni:
        q_uni = _TOKEN_RE.findall(query.lower())
    q_bi = bigrams(preprocess(query, expand=False))
    q_tf = Counter(q_uni)
    q_bi_tf = Counter(q_bi)
    raw_words = set(_TOKEN_RE.findall(query.lower())) - STOPWORDS

    q_vec = {}
    for t, c in q_tf.items():
        idf = math.log(1 + n / (1 + df_uni.get(t, 0)))
        q_vec[t] = (1 + math.log(c)) * idf
    for b, c in q_bi_tf.items():
        idf = math.log(1 + n / (1 + df_bi.get(b, 0)))
        q_vec["bi:" + b] = 1.5 * (1 + math.log(c)) * idf
    q_norm = math.sqrt(sum(v * v for v in q_vec.values())) or 1.0

    scored = []
    max_bm25 = 0.0
    raw_results = []
    for e, uni, bi, tf_u, tf_b in docs:
        bm25 = 0.0
        dl = max(1, len(uni))
        k1, b = 1.5, 0.75
        for t in set(q_uni):
            if t not in tf_u:
                continue
            idf = math.log(1 + (n - df_uni[t] + 0.5) / (df_uni[t] + 0.5))
            f = tf_u[t]
            bm25 += idf * f * (k1 + 1) / (f + k1 * (1 - b + b * dl / max(1.0, avg_len)))
        max_bm25 = max(max_bm25, bm25)

        d_vec = {}
        for t, c in tf_u.items():
            idf = math.log(1 + n / (1 + df_uni.get(t, 0)))
            d_vec[t] = (1 + math.log(c)) * idf
        for bg, c in tf_b.items():
            idf = math.log(1 + n / (1 + df_bi.get(bg, 0)))
            d_vec["bi:" + bg] = 1.5 * (1 + math.log(c)) * idf
        d_norm = math.sqrt(sum(v * v for v in d_vec.values())) or 1.0
        dot = sum(v * d_vec.get(k, 0.0) for k, v in q_vec.items())
        tfidf_cos = dot / (q_norm * d_norm)

        kb_words = set(_TOKEN_RE.findall(f"{e['topic']} {e['subtopic']} {e['concept_title']} {e['keywords']}".lower()))
        overlap = sorted(raw_words & kb_words)
        exact_boost = min(0.3, 0.08 * len(overlap))

        raw_results.append((e, bm25, tfidf_cos, exact_boost, overlap))

    for e, bm25, tfidf_cos, exact_boost, overlap in raw_results:
        bm25_norm = (bm25 / max_bm25) if max_bm25 > 0 else 0.0
        hybrid = 0.50 * bm25_norm + 0.35 * min(1.0, tfidf_cos * 2.2) + 0.15 * (exact_boost / 0.3)
        if hybrid > 0.02 or overlap:
            scored.append((hybrid, e, overlap))

    scored.sort(key=lambda x: -x[0])
    return [{**e, "score": round(min(1.0, s), 3), "matched_terms": overlap} for s, e, overlap in scored[:top_k]]


async def hybrid_search(query, topic=None, approach=None, verified_only=False, top_k=5):
    return search(query, topic=topic, approach=approach, verified_only=verified_only, top_k=top_k)
