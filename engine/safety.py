from .kb import HELPLINES

LIMITS = {"phq9": 15, "gad7": 15, "isi": 22, "pss10": 27}  # "elevated" totals per scale


def helplines():
    return {
        "emergency": HELPLINES["emergency"],
        "india": HELPLINES["india"],
        "international": HELPLINES["international"],
        "verified_on": HELPLINES["verified_on"],
    }


def banner(level, reasons=()):
    # fixed safety copy, never written by the model
    base = {"level": level, "reasons": list(reasons), "helplines": helplines(), "source": "app_policy"}
    if level == "crisis":
        return {**base,
                "headline": "Please reach out to someone now",
                "message": "If you might act on thoughts of hurting yourself, or you are in danger right now, call 112 or go to the nearest emergency department. "
                           "If you can, tell someone near you where you are. Tele-MANAS (14416) is free and answers day and night."}
    if level == "elevated":
        return {**base,
                "headline": "Talking to a professional is worth doing soon",
                "message": "A screening scale cannot diagnose anything, but results at this level are a good reason to book time with a counsellor, "
                           "doctor or psychiatrist. Tele-MANAS (14416) can be a first step."}
    return {**base, "headline": "Support is there if things change",
            "message": "If this starts to feel heavier, these lines are free and open to anyone."}


def from_scales(results):
    level, reasons = "none", []
    for r in results:
        if r.get("safety_item"):
            level = "crisis"
            reasons.append("You marked thoughts of being better off dead or of hurting yourself on the PHQ-9 (item 9)")
    if level != "crisis":
        for r in results:
            if r["total"] >= LIMITS.get(r["id"], 999):
                level = "elevated"
                reasons.append(f"{r['name']} total of {r['total']} ('{r['band']}')")
    return level, reasons
