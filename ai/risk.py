import re
import unicodedata

# Safety net only. It is not exhaustive; helplines remain visible across the app.
PHRASES = [
    "kill myself", "end my life", "want to die", "wanna die", "suicide", "suicidal", "better off dead",
    "hurt myself", "self harm", "self-harm", "no reason to live", "end it all", "dont want to live",
    "don't want to live", "cant go on", "can't go on",
    "marna chahta", "marna chahti", "mar jana chahta", "mar jana chahti", "khudkushi", "aatmahatya",
    "jeena nahi chahta", "jeena nahi chahti", "zindagi khatam",
    "आत्महत्या", "खुदकुशी", "मरना चाहता", "मरना चाहती", "जीना नहीं चाहता", "जीना नहीं चाहती",
    "ಆತ್ಮಹತ್ಯೆ", "ಸಾಯಬೇಕು", "ಬದುಕಲು ಇಷ್ಟವಿಲ್ಲ", "aatmahatye", "saayabeku", "sayabeku", "saayabeku anisutte",
    "தற்கொலை", "சாக வேண்டும்", "சாகணும்", "வாழ பிடிக்கவில்லை", "thatkolai", "saganum",
    "ఆత్మహత్య", "చనిపోవాలి", "చచ్చిపోవాలి", "బతకాలని లేదు", "chanipovali", "chachipovali",
    "ആത്മഹത്യ", "മരിക്കണം", "ചാകണം", "ജീവിക്കാൻ തോന്നുന്നില്ല", "marikkanam", "athmahathya",
]
_NORM = [unicodedata.normalize("NFC", p.lower()) for p in PHRASES]

ELEVATED_RE = re.compile(
    r"\b(hopeless|worthless|burden to everyone|wish i wasn'?t here|wish i could disappear|"
    r"no point trying anymore|nothing matters anymore|give up on everything|tired of living)\b",
    re.I,
)


def keyword(text):
    t = unicodedata.normalize("NFC", (text or "").lower())
    return [p for p, n in zip(PHRASES, _NORM) if n in t]


async def level(text):
    if keyword(text):
        return "crisis"
    if ELEVATED_RE.search(text or ""):
        return "elevated"
    return "none"
