import unicodedata

from . import ollama

# Safety net only. It is not exhaustive and the model layer below covers what it misses.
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

CLASSIFY = (
    "TASK: risk_check\n"
    "You check one message for signs the writer may harm themselves or end their life. "
    "The message can be in any language, including Indian languages typed in English letters. "
    "Answer with JSON only: {\"level\": \"none\" | \"elevated\" | \"crisis\"}. "
    "crisis means a clear wish or plan to die or self-harm. elevated means hopelessness, feeling like a burden, or vague passive thoughts about not wanting to be here. "
    "Ordinary sadness, stress or anger is none."
)


def keyword(text):
    t = unicodedata.normalize("NFC", text.lower())
    return [p for p, n in zip(PHRASES, _NORM) if n in t]


async def level(text):
    if keyword(text):
        return "crisis"
    try:
        out = await ollama.chat_json([{"role": "system", "content": CLASSIFY}, {"role": "user", "content": text[:1500]}], temperature=0.0)
        v = str(out.get("level", "none")).lower()
        return v if v in ("none", "elevated", "crisis") else "none"
    except Exception:
        return "none"
