"""Ask your installed Ollama model to reply in each supported language, so you can judge it yourself.

Run:  python scripts/probe_languages.py
Read the replies (or have a fluent speaker read them). A small model may produce
broken Kannada, Telugu or Malayalam; if so, try a larger model via QM_MODEL.
"""
import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import config
from ai import lang as L, ollama, prompts

SAMPLES = {
    "English": "I have been overthinking everything at work and I can't sleep.",
    "Hindi": "मैं काम को लेकर बहुत ज़्यादा सोचता रहता हूँ और रात को नींद नहीं आती।",
    "Kannada": "ನಾನು ಕೆಲಸದ ಬಗ್ಗೆ ತುಂಬಾ ಯೋಚಿಸುತ್ತೇನೆ, ರಾತ್ರಿ ನಿದ್ದೆ ಬರುವುದಿಲ್ಲ.",
    "Kanglish": "Nanu work bagge thumba overthink madtini, raatri nidde barolla.",
    "Tamil": "வேலையைப் பற்றி அதிகமாக யோசிக்கிறேன், இரவில் தூக்கம் வருவதில்லை.",
    "Telugu": "నేను పని గురించి ఎక్కువగా ఆలోచిస్తున్నాను, రాత్రి నిద్ర పట్టడం లేదు.",
    "Malayalam": "ജോലിയെക്കുറിച്ച് ഞാൻ വല്ലാതെ ആലോചിക്കുന്നു, രാത്രി ഉറക്കം വരുന്നില്ല.",
}


async def main():
    print(f"Model: {config.MODEL} at {config.OLLAMA_URL}\n")
    h = await ollama.health()
    if not h["up"] or not h["model_ready"]:
        print("Ollama is not running or the model is not downloaded. Run: ollama pull " + config.MODEL)
        return
    for name, text in SAMPLES.items():
        lang = L.resolve(text, "auto")
        msgs = prompts.companion_messages([{"role": "user", "content": text}], L.rule(lang, "auto"), "")
        try:
            reply = await ollama.chat(msgs, temperature=0.7)
        except ollama.AIUnavailable as e:
            reply = f"[failed: {e.message}]"
        print(f"=== {name} (detected: {lang['name'] or 'Latin script'}) ===\n> {text}\n{reply.strip()}\n")


asyncio.run(main())
