SCRIPTS = [
    (0x0900, 0x097F, "hi", "Hindi", "Devanagari"),
    (0x0980, 0x09FF, "bn", "Bengali", "Bengali"),
    (0x0A00, 0x0A7F, "pa", "Punjabi", "Gurmukhi"),
    (0x0A80, 0x0AFF, "gu", "Gujarati", "Gujarati"),
    (0x0B80, 0x0BFF, "ta", "Tamil", "Tamil"),
    (0x0C00, 0x0C7F, "te", "Telugu", "Telugu"),
    (0x0C80, 0x0CFF, "kn", "Kannada", "Kannada"),
    (0x0D00, 0x0D7F, "ml", "Malayalam", "Malayalam"),
]
NAMES = {"en": "English", "hi": "Hindi", "kn": "Kannada", "ta": "Tamil", "te": "Telugu", "ml": "Malayalam",
         "bn": "Bengali", "gu": "Gujarati", "pa": "Punjabi"}
CHOICES = ["en", "hi", "kn", "ta", "te", "ml"]


def detect(text):
    # script based only. Romanized text (Kanglish, Hinglish) shows up as Latin and is handled by the model
    counts = {}
    letters = 0
    for ch in text:
        if not ch.isalpha():
            continue
        letters += 1
        o = ord(ch)
        for lo, hi, code, name, script in SCRIPTS:
            if lo <= o <= hi:
                counts[code] = counts.get(code, 0) + 1
                break
    if letters and counts:
        code = max(counts, key=counts.get)
        if counts[code] / letters >= 0.25:
            return {"code": code, "name": NAMES[code], "script": "native"}
    return {"code": None, "name": None, "script": "latin"}


def resolve(text, pref="auto"):
    d = detect(text)
    if d["code"]:
        return d
    if pref and pref != "auto" and pref in NAMES:
        return {"code": pref, "name": NAMES[pref], "script": "latin" if pref != "en" else "latin"}
    return {"code": "en", "name": "English", "script": "latin"}


def rule(lang, pref="auto"):
    fallback = NAMES.get(pref, "English") if pref and pref != "auto" else "English"
    return (
        "Reply in the same language and script the user used in their latest message. "
        "If they write an Indian language in Latin letters (for example Kannada or Hindi typed in English letters, "
        "often called Kanglish or Hinglish), reply in that same romanized style. "
        f"If you cannot tell, use {fallback}."
    )
