"""Small local text analysis: emotion words, sentiment, intent, keywords.

It is a word-list method. It works on English and on a limited set of romanized
Hindi and Kannada words. Text in other scripts is reported as 'unsupported' and the
model's own reading is used instead. It is a rough signal for pacing a conversation
and for charts, never a clinical measure.
"""
import re
from collections import Counter

from ai import lang as L, risk

EMOTIONS = {
    "sadness": "sad down low unhappy depressed miserable crying cried cry tearful heartbroken grief hurt empty numb hopeless udaas dukhi dukh bejar bejaru kasta",
    "anxiety": "anxious anxiety worried worry nervous panic panicky uneasy restless overthinking overthink tense scared chinta ghabrahat tension chinte bhaya",
    "stress": "stressed stress overwhelmed pressure deadline deadlines burnt burnout swamped exhausted pareshan pareshaan ottada",
    "anger": "angry anger furious irritated annoyed frustrated mad resentful rage gussa gussa krodha kopa",
    "loneliness": "lonely alone isolated ignored abandoned left-out akela akelapan ontiyaagi",
    "fear": "afraid fear frightened terrified dread dar darr",
    "tiredness": "tired exhausted drained fatigue sleepy sleepless insomnia thak thaka thaki nidde",
    "guilt": "guilty ashamed shame regret embarrassed sorry sharam",
    "joy": "happy glad joy excited proud grateful thankful cheerful khush khushi santosha",
    "calm": "calm relaxed peaceful relieved hopeful okay fine shaant nemmadi",
}
POSITIVE = set("good great happy glad proud calm relieved hopeful fine okay grateful thankful love enjoy enjoyed peaceful excited lucky supported khush acchha accha chennagide".split())
NEGATIVE = set("bad worse sad tired anxious worried stressed angry hurt lonely alone hopeless worthless empty useless afraid scared guilty ashamed terrible awful miserable exhausted overwhelmed numb cry crying hate failed failure pareshan udaas dukhi kasta bejar".split())
NEGATORS = {"not", "no", "never", "dont", "don't", "cant", "can't", "cannot", "isnt", "isn't", "wasnt", "wasn't", "nahi", "nahin", "illa", "alla"}
STOP = set("the a an and or but if then so to of in on at for with about as is are was were be been am i me my mine you your it its this that these those we they he she them his her not no do does did have has had will would can could should just very really too also from by up out what when where why how who which there here than into over after before because still been get got going went like feel feeling felt".split())

TOKEN = re.compile(r"[a-z][a-z'\-]*", re.I)
_WORD2EMO = {w: e for e, words in EMOTIONS.items() for w in words.split()}


def _tokens(text):
    return [t.lower() for t in TOKEN.findall(text)]


def _negated(toks, i):
    return any(t in NEGATORS or t.endswith("n't") for t in toks[max(0, i - 3):i])


def analyze(text):
    """Returns {'supported', 'sentiment' (-1..1 or None), 'emotions' [names], 'intent'}."""
    text = (text or "").strip()
    if risk.keyword(text):
        intent = "crisis"
    else:
        intent = _intent(text)
    if L.detect(text)["script"] == "native":
        return {"supported": False, "sentiment": None, "emotions": [], "intent": intent}
    toks = _tokens(text)
    score, n = 0.0, 0
    found = Counter()
    for i, t in enumerate(toks):
        neg = _negated(toks, i)
        if t in POSITIVE:
            score += -1 if neg else 1
            n += 1
        elif t in NEGATIVE:
            score += 0.5 if neg else -1
            n += 1
        emo = _WORD2EMO.get(t)
        if emo and not neg:
            found[emo] += 1
    sentiment = round(max(-1.0, min(1.0, score / max(3, n))), 2) if n else 0.0
    return {"supported": True, "sentiment": sentiment, "emotions": [e for e, _ in found.most_common(3)], "intent": intent}


def _intent(text):
    t = text.lower().strip()
    if re.match(r"^(hi|hello|hey|namaste|namaskara|good (morning|evening|afternoon))\b", t) and len(t) < 40:
        return "greeting"
    if re.search(r"\b(thank you|thanks|thankful)\b", t) and len(t) < 80:
        return "gratitude"
    if re.search(r"\b(what should i do|how (do|can|should) i|any (tips|advice|suggestions)|help me|what can i do|kya karu|enu maadali)\b", t):
        return "seeking_advice"
    if re.search(r"^(what|why|how|is|are|does|do) .*\?$", t) and not re.search(r"\b(i|my|me)\b", t):
        return "seeking_info"
    if re.search(r"\b(i got|i passed|i won|good news|i am happy|i'm happy|went well|promoted|selected)\b", t):
        return "sharing_positive"
    if re.search(r"\b(i|my|me|i'm|i am|i feel|i've)\b", t):
        return "sharing_feelings"
    return "other"


def keywords(texts, n=6):
    c = Counter()
    for tx in texts:
        for t in _tokens(tx):
            if len(t) > 3 and t not in STOP and t not in _WORD2EMO:
                c[t] += 1
    return [w for w, k in c.most_common(n) if k >= 2]


def patterns(rows):
    """rows: dicts with emotion (comma text), sentiment (float|None), created (ts). Counts only, nothing inferred."""
    emo = Counter()
    sent = []
    for r in rows:
        for e in (r.get("emotion") or "").split(","):
            if e:
                emo[e] += 1
        if r.get("sentiment") is not None:
            sent.append(r["sentiment"])
    return {
        "messages_analyzed": len(rows),
        "emotions": [{"name": k, "count": v} for k, v in emo.most_common(6)],
        "avg_sentiment": round(sum(sent) / len(sent), 2) if sent else None,
    }


def hint(a):
    """One line for the model prompt. Marked as approximate so it is not treated as fact."""
    if not a["supported"]:
        return ""
    bits = []
    if a["emotions"]:
        bits.append("possible feelings in their words: " + ", ".join(a["emotions"]))
    if a["sentiment"] is not None and abs(a["sentiment"]) >= 0.3:
        bits.append("overall tone leans " + ("positive" if a["sentiment"] > 0 else "negative"))
    bits.append("they seem to be " + {"greeting": "greeting you", "gratitude": "thanking you", "seeking_advice": "asking for advice",
                                       "seeking_info": "asking for information", "sharing_positive": "sharing something good",
                                       "sharing_feelings": "sharing how they feel", "crisis": "in distress", "other": "making a general remark"}[a["intent"]])
    return "Rough word-list reading of their latest message (may be wrong, trust their own words over this): " + "; ".join(bits) + "."
