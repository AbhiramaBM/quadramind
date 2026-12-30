from .kb import SCALES

DOMAIN_SCALES = {
    "lowMood": ["phq9"],
    "anxiety": ["gad7"],
    "burnout": ["pss10"],
    "sleepDebt": ["isi"],
    "acuteDistress": ["gad7", "pss10"],  # no scale of its own in the reference set
}


def pick(order, sup):
    # scales for the two leading domains, plus the PHQ-9 whenever mood shows any real signal
    ids = []
    for d in order[:2]:
        for s in DOMAIN_SCALES[d]:
            if s not in ids:
                ids.append(s)
    if "phq9" not in ids and sup.get("lowMood", 0) >= 0.2:
        ids.append("phq9")
    return ids[:3]


def public(scale_id):
    s = SCALES[scale_id]
    return {
        "id": s["id"],
        "name": s["name"],
        "measures": s["measures"],
        "domain": s["domain"],
        "stem": s["stem"],
        "options": s["options"],
        "items": s["items"],
        "functional": s["functional"],
        "bandsNote": s.get("bandsNote"),
    }


def band_for(scale, total):
    for b in scale["bands"]:
        if b["min"] <= total <= b["max"]:
            return b
    return scale["bands"][-1]


def score(scale_id, responses, functional=None):
    s = SCALES[scale_id]
    total = 0
    for item in s["items"]:
        if item["id"] not in responses:
            raise ValueError(f"missing answer for {item['id']}")
        opts = item.get("options") or s["options"]
        top = max(o["value"] for o in opts)
        v = int(responses[item["id"]])
        if v < 0 or v > top:
            raise ValueError(f"bad value for {item['id']}")
        total += (top - v) if item["id"] in s["reverse"] else v

    band = band_for(s, total)
    safety_val = None
    if s["safetyItem"]:
        safety_val = int(responses[s["safetyItem"]])

    cut = s["cutoff"]
    return {
        "id": scale_id,
        "name": s["name"],
        "domain": s["domain"],
        "total": total,
        "max": s["maxScore"],
        "band": band["label"],
        "tier": band["tier"],
        "cutoff_met": (total >= cut["score"]) if cut else None,
        "cutoff_text": cut["text"] if cut else None,
        "functional": functional,
        "safety_item": safety_val,
        "reverse_scored": list(s["reverse"]),
    }
