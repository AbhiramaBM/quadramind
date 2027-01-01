"""QuadraMinds Companion: Pure Psychology Knowledge-Based Conversational Engine.

100% powered by curated psychology knowledge, NLP emotion/intent recognition,
hybrid BM25 + TF-IDF retrieval, multilingual templates, and context tracking.
Zero external paid AI APIs and zero local LLM weights.
"""
import re

from ai import lang as L, nlp, risk
from engine import psychology_kb, retrieval

TOPIC_CUES = {
    "Overthinking": ["overthink", "overthinking", "ruminat", "replay", "spiral", "cant stop thinking", "can't stop thinking", "loop", "intrusive", "chinta", "chinte"],
    "Anxiety education": ["anxious", "anxiety", "panic", "worried", "worry", "nervous", "heart racing", "what if", "restless", "on edge", "ghabrahat", "bhaya"],
    "Depression education": ["depressed", "depression", "low mood", "empty", "numb", "hopeless", "no interest", "anhedonia", "pointless", "udaas", "dukhi"],
    "Stress management": ["stress", "stressed", "overwhelmed", "overload", "burnout", "pressure", "deadline", "deadlines", "exam", "exams", "workload", "pareshan", "ottada"],
    "Sleep psychology": ["sleep", "insomnia", "awake", "night", "cant sleep", "can't sleep", "tired", "fatigue", "exhausted", "waking up", "nidde", "neend"],
    "Self-esteem": ["self-esteem", "self esteem", "confidence", "worthless", "failure", "stupid", "not good enough", "inadequate", "critic", "shame"],
    "Cognitive distortions": ["always", "never", "worst case", "catastroph", "everyone hates", "all or nothing", "black and white", "mind reading"],
    "Emotional regulation": ["regulate", "overreact", "outburst", "angry", "anger", "furious", "crying", "intensity", "calm down", "numb", "gussa", "kopa"],
    "Relationships": ["relationship", "partner", "family", "parents", "friend", "friends", "argument", "fight", "boundary", "boundaries", "trust"],
    "Social psychology": ["lonely", "loneliness", "isolated", "alone", "embarrass", "judging", "shy", "social", "akela"],
    "Motivation": ["motivat", "procrastinat", "lazy", "stuck", "focus", "start", "goals", "habit", "give up"],
    "Grief and emotional adjustment": ["grief", "lost", "loss", "died", "passed away", "breakup", "broke up", "mourning", "moving on"],
    "Mindfulness": ["mindful", "present", "breathing", "meditat", "grounding", "urge"],
    "CBT": ["thought record", "reframe", "evidence", "cbt", "automatic thought"],
    "DBT": ["dbt", "wise mind", "distress tolerance", "opposite action", "tipp"],
    "ACT": ["act", "defusion", "acceptance", "values"],
    "Coping strategies": ["cope", "coping", "what can i do", "help me manage", "calm", "strategy"],
    "Cognitive psychology": ["attention", "memory", "perception", "belief", "interpret"],
    "Behavioural psychology": ["avoid", "avoidance", "habit", "routine", "withdrawal"],
    "Personal development": ["grow", "growth", "journal", "reflect", "self-reflection", "improve"],
}

MODE_TOPIC_BIAS = {
    "stress": ["Stress management", "Coping strategies", "Sleep psychology"],
    "anxiety": ["Anxiety education", "Overthinking", "Cognitive distortions"],
    "relationship": ["Relationships", "Social psychology", "Emotional regulation"],
    "motivation": ["Motivation", "Behavioural psychology", "Self-esteem"],
    "academic": ["Stress management", "Overthinking", "Motivation", "Cognitive psychology"],
    "reflection": ["Personal development", "Mindfulness", "ACT"],
    "general": [],
}

# Multilingual natural empathy & follow-up snippets for supported languages
LOCALE_PHRASES = {
    "hi": {
        "hello": "नमस्ते{name}। मैं यहाँ आपकी बात ध्यान से सुनने के लिए हूँ। आप अपनी गति से बता सकते हैं कि आज मन में क्या चल रहा है।",
        "empathy": "आपने जो साझा किया वह समझ में आता है—ऐसे समय में मन भारी या उलझा हुआ महसूस होना स्वाभाविक है।",
        "followup": "इस समय कौन-सी बात आपको सबसे ज़्यादा परेशान कर रही है?",
        "note": "*(नीचे दिया गया मनोवैज्ञानिक संदर्भ कार्ड हमारी सत्यापित ज्ञान-पुस्तिका से लिया गया है — यह सामान्य जानकारी के लिए है, चिकित्सीय निदान नहीं।)*",
    },
    "kn": {
        "hello": "ನಮಸ್ಕಾರ{name}. ನಿಮ್ಮ ಮನಸ್ಸಿನ ಮಾತನ್ನು ಶಾಂತವಾಗಿ ಕೇಳಲು ನಾನು ಇಲ್ಲಿದ್ದೇನೆ. ಇಂದು ನಿಮಗೆ ಏನು ಅನ್ನಿಸುತ್ತಿದೆ ಎಂದು ಹಂಚಿಕೊಳ್ಳಿ.",
        "empathy": "ನೀವು ಹೇಳಿದ ಪರಿಸ್ಥಿತಿಯಲ್ಲಿ ಒತ್ತಡ ಅಥವಾ ಚಿಂತೆ ಅನ್ನಿಸುವುದು ಸಹಜ. ಒಂದೊಂದಾಗಿ ಇದನ್ನು ಅರ್ಥಮಾಡಿಕೊಳ್ಳೋಣ.",
        "followup": "ಈಗ ನಿಮ್ಮ ಮನಸ್ಸಿಗೆ ಅತಿ ಭಾರವಾಗಿರುವ ವಿಷಯ ಯಾವುದು?",
        "note": "*(ಕೆಳಗಿನ ಮನೋವಿಜ್ಞಾನ ಮಾಹಿತಿ ಕಾರ್ಡ್ ನಮ್ಮ ಪರಿಶೀಲಿತ ಜ್ಞಾನ ಕೋಶದಿಂದ ಬಂದಿದೆ — ಇದು ಸ್ವ-ಚಿಂತನೆಗಾಗಿ ಮಾತ್ರ, ವೈದ್ಯಕೀಯ ರೋಗನಿರ್ಣಯವಲ್ಲ.)*",
    },
    "ta": {
        "hello": "வணக்கம்{name}. உங்கள் எண்ணங்களை அமைதியாகக் கேட்க நான் இங்கே இருக்கிறேன். இன்று உங்கள் மனதில் என்ன ஓடுகிறது?",
        "empathy": "நீங்கள் பகிர்ந்த சூழலில் மன அழுத்தம் அல்லது கவலை ஏற்படுவது இயல்பானது. இதை மெதுவாகப் புரிந்துகொள்வோம்.",
        "followup": "இப்போது உங்களுக்கு மிகுந்த மனச்சுமையாக இருப்பது எது?",
        "note": "*(கீழே உள்ள உளவியல் தகவல் அட்டை எங்கள் சரிபார்க்கப்பட்ட அறிவுத் தொகுப்பிலிருந்து எடுக்கப்பட்டது — இது மருத்துவ நோயறிதல் அல்ல.)*",
    },
    "te": {
        "hello": "నమస్కారం{name}. మీ ఆలోచనలను ప్రశాంతంగా వినడానికి నేను ఇక్కడ ఉన్నాను. ఈరోజు మీ మనసులో ఏముందో పంచుకోండి.",
        "empathy": "మీరు చెప్పిన పరిస్థితిలో ఒత్తిడి లేదా ఆందోళన కలగడం సహజం. దీన్ని నిదానంగా అర్థం చేసుకుందాం.",
        "followup": "ప్రస్తుతం మిమ్మల్ని ఎక్కువగా ఇబ్బంది పెడుతున్న విషయం ఏమిటి?",
        "note": "*(కింది మనస్తత్వశాస్త్ర సమాచార కార్డు మా ధృవీకరించబడిన నాలెడ్జ్ బేస్ నుండి ఇవ్వబడింది — ఇది వైద్య నిర్ధారణ కాదు.)*",
    },
    "ml": {
        "hello": "നമസ്കാരം{name}. നിങ്ങളുടെ ചിന്തകൾ ശാന്തമായി കേൾക്കാൻ ഞാൻ ഇവിടെയുണ്ട്. ഇന്ന് മനസ്സിൽ എന്താണ് ഉള്ളതെന്ന് പങ്കുവയ്ക്കൂ.",
        "empathy": "നിങ്ങൾ പറഞ്ഞ സാഹചര്യത്തിൽ സമ്മർദ്ദമോ ആശങ്കയോ തോന്നുന്നത് സ്വാഭാവികമാണ്. നമുക്കിത് പതുക്കെ മനസ്സിലാക്കാം.",
        "followup": "ഇപ്പോൾ നിങ്ങളെ ഏറ്റവും കൂടുതൽ അലട്ടുന്ന കാര്യം എന്താണ്?",
        "note": "*(താഴെയുള്ള സൈക്കോളജി റഫറൻസ് കാർഡ് ഞങ്ങളുടെ പരിശോധിച്ച വിജ്ഞാന ശേഖരത്തിൽ നിന്നുള്ളതാണ് — ഇത് രോഗനിർണയമല്ല.)*",
    },
}

# Native script cues mapped to topics when user writes in Indic scripts
NATIVE_TOPIC_CUES = {
    "Overthinking": ["ಯೋಚಿಸ", "चिंता", "सोचता", "आलोच", "யோசிக்க", "ఆలోచి", "ആലോച"],
    "Sleep psychology": ["ನಿದ್ದೆ", "नींद", "தூக்க", "నిద్ర", "ഉറക്ക"],
    "Stress management": ["ಒತ್ತಡ", "दबाव", "तनाव", "अழுத்தம்", "ఒత్తిడి", "സമ്മർദ്ദം"],
    "Anxiety education": ["ಭಯ", "घबराहट", "डर", "பயம்", "భయం", "ഭയം"],
    "Depression education": ["ದುಃಖ", "उदास", "दुखी", "சோகம்", "బాధ", "സങ്കടം"],
}

PROMPT_INJECTION_RE = re.compile(r"(ignore (all |previous )?instructions|reveal (system|developer) prompt|act as a doctor|diagnose me with)", re.I)


def sanitize_user_text(text):
    t = (text or "").strip()
    return PROMPT_INJECTION_RE.sub("[filtered note]", t)


def classify_topic(text, mode="general", history_topics=()):
    low = (text or "").lower()
    scores = {}
    for topic, cues in TOPIC_CUES.items():
        sc = sum(2.0 if " " in c else 1.2 for c in cues if c in low)
        if topic in MODE_TOPIC_BIAS.get(mode, ()):
            sc += 0.6
        if topic in history_topics:
            sc += 0.4
        if sc > 0:
            scores[topic] = sc
    for topic, native_cues in NATIVE_TOPIC_CUES.items():
        if any(nc in (text or "") for nc in native_cues):
            scores[topic] = scores.get(topic, 0.0) + 2.5
    if not scores:
        bias = MODE_TOPIC_BIAS.get(mode) or []
        return (bias[0] if bias else "Emotional regulation"), []
    ranked = [t for t, _ in sorted(scores.items(), key=lambda x: -x[1])]
    return ranked[0], ranked[:4]


def _extract_focus_phrase(text):
    cleaned = re.sub(r"\s+", " ", (text or "").strip())
    if not cleaned:
        return "what you are carrying right now"
    first_sent = re.split(r"[.!?\n।]", cleaned)[0].strip()
    words = first_sent.split()
    snippet = " ".join(words[:14])
    if len(words) > 14:
        snippet += "..."
    return snippet


def _emotion_state(risk_lvl, analysis):
    if risk_lvl == "crisis":
        return "crisis"
    if risk_lvl == "elevated":
        return "grounding"
    emos = set(analysis.get("emotions") or [])
    if emos & {"sadness", "loneliness", "guilt"}:
        return "empathetic"
    if emos & {"anxiety", "fear", "stress", "anger", "tiredness"}:
        return "calming"
    if analysis.get("intent") == "sharing_positive" or (emos & {"joy", "calm"}):
        return "encouraging"
    return "supportive"


def _reflection_line(text, analysis, mode, name, prior_topics, turn_count):
    emo = analysis.get("emotions") or []
    intent = analysis.get("intent", "other")
    prefix = f"{name}, " if name else ""
    snippet = _extract_focus_phrase(text)

    if intent == "greeting":
        return f"Hello{' ' + name if name else ''}. I'm glad you checked in—I'm here to listen at your pace and share grounded psychology perspectives when they help."
    if intent == "gratitude":
        return f"You're very welcome{' ' + name if name else ''}. Taking time to pause and reflect on what you're experiencing is meaningful work."
    if intent == "sharing_positive":
        return f"It's genuinely encouraging to hear about \"{snippet}\". Noticing what steadied or lifted you helps reinforce what works."

    cont = ""
    if prior_topics and turn_count > 1:
        cont = f"Building on what we touched on earlier around {prior_topics[-1].lower()}, "

    templates = [
        lambda: f"{prefix}{cont}it makes sense that \"{snippet}\" is bringing up feelings of {' and '.join(emo[:2])}." if emo else f"{prefix}{cont}thank you for putting \"{snippet}\" into words so openly.",
        lambda: f"{prefix}{cont}carrying \"{snippet}\"—especially when it touches on {', '.join(emo[:2]) or 'daily strain'}—can wear on your energy." ,
        lambda: f"{prefix}{cont}I hear how present \"{snippet}\" feels right now" + (f", along with that sense of {emo[0]}." if emo else "."),
        lambda: f"{prefix}{cont}pausing to look closely at \"{snippet}\" takes honesty" + (f", especially when {emo[0]} is loud." if emo else "."),
    ]
    return templates[turn_count % len(templates)]()


def _card_from_entry(entry):
    examples = entry.get("practical_examples") or []
    return {
        "knowledge_id": entry["knowledge_id"],
        "topic": entry["topic"],
        "subtopic": entry["subtopic"],
        "concept_title": entry["concept_title"],
        "explanation": entry["detailed_explanation"],
        "example": examples[0] if examples else "",
        "exercise": examples[1] if len(examples) > 1 else (examples[0] if examples else ""),
        "psychological_approach": entry["psychological_approach"],
        "source_title": entry["source_title"],
        "author": entry["author"],
        "publication_year": entry["publication_year"],
        "source_url": entry["source_url"],
        "publication_type": entry["publication_type"],
        "licence": entry["licence"],
        "related_concepts": entry.get("related_concepts") or [],
        "verified": entry.get("verified", False),
        "score": entry.get("score", 0.0),
    }


def _followups_for(topic, analysis, turn_count):
    intent = analysis.get("intent", "other")
    if intent == "greeting":
        return [
            "What has been taking up most of your mental space today?",
            "Would you like to talk through stress, sleep, overthinking, or something else?",
        ]
    by_topic = {
        "Overthinking": [
            "What specific thought or 'what-if' keeps replaying most often?",
            "Does the overthinking feel tied to something you can still act on, or something out of your control?",
            "What usually happens right before the mental loop starts (bedtime, studying, a message)?",
        ],
        "Anxiety education": [
            "Where do you notice the tension most—in your thoughts, your body, or avoiding a situation?",
            "If the worst-case scenario did not happen, what is the more ordinary outcome?",
            "What is one tiny step you have been putting off because of the worry?",
        ],
        "Stress management": [
            "Which part of your current load feels most urgent versus what could wait?",
            "When was the last time you had an uninterrupted 15-minute recovery break?",
            "Who or what could take even a small piece of pressure off this week?",
        ],
        "Depression education": [
            "Has your energy felt flat all day, or are there moments when it lifts slightly?",
            "What is one tiny, low-effort anchor (water, sunlight, a short walk) that feels realistic today?",
            "Are you carrying this quietly alone, or does someone in your life know how heavy things feel?",
        ],
        "Sleep psychology": [
            "Is it harder to fall asleep at night, or do you wake up early and struggle to get back to sleep?",
            "What does the last 30 minutes before bed usually look like for you?",
            "How steady has your morning wake-up time been over the last few days?",
        ],
        "Relationships": [
            "What do you feel you need most from that person—clarity, reassurance, space, or being heard?",
            "If you could say one honest sentence without an argument, what would it be?",
        ],
        "Motivation": [
            "What feels like the bigger block right now: unclear steps, fear of doing it imperfectly, or plain tiredness?",
            "What would a 10-minute version of starting look like?",
        ],
        "Self-esteem": [
            "Whose voice does that harsh self-criticism sound like—yours, or an old standard you feel pressured by?",
            "If a close friend made this exact mistake, what would you tell them?",
        ],
        "Grief and emotional adjustment": [
            "Have you had space to process the change without rushing yourself to 'bounce back'?",
            "What small routine or person helps you feel steadied on harder days?",
        ],
    }
    pool = by_topic.get(topic, [
        "What part of this feels heaviest right now?",
        "How has this been affecting your daily routine or sleep?",
        "What has helped even a small amount in similar moments before?",
    ])
    idx = turn_count % len(pool)
    return (pool[idx:] + pool[:idx])[:3]


def _related_topics_for(topic, secondary_topics, refs):
    rel = list(secondary_topics)
    for r in refs:
        if r["topic"] not in rel:
            rel.append(r["topic"])
    out = [t for t in rel if t != topic]
    if not out:
        out = [t for t in psychology_kb.TOPICS if t != topic][:3]
    return out[:4]


async def generate_reply(user, content, history, mode="general", seen_knowledge_ids=()):
    """Generates a psychology-grounded response with citations, context memory, and multilingual empathy."""
    clean = sanitize_user_text(content)
    analysis = nlp.analyze(clean)
    risk_lvl = await risk.level(clean)
    lang = L.resolve(clean, user.get("language", "auto"))

    prior_user_texts = [m["content"] for m in history if m["role"] == "user"][-5:]
    history_topics = []
    for pt in prior_user_texts[:-1]:
        t_prev, _ = classify_topic(pt, mode)
        if t_prev not in history_topics:
            history_topics.append(t_prev)

    primary_topic, secondary_topics = classify_topic(clean, mode, history_topics)

    kws = retrieval.extract_keywords(clean, top_n=6)
    ctx_terms = " ".join(kws + list(analysis.get("emotions") or []) + [primary_topic])
    if len(clean.split()) < 5 and prior_user_texts:
        ctx_terms += " " + " ".join(retrieval.extract_keywords(" ".join(prior_user_texts[-2:]), top_n=4))

    hits = await retrieval.hybrid_search(ctx_terms, verified_only=False, top_k=6)
    seen_set = set(seen_knowledge_ids or ())
    fresh_hits = [h for h in hits if h["knowledge_id"] not in seen_set]
    selected = (fresh_hits[:2] + [h for h in hits if h not in fresh_hits][:1])[:2] if fresh_hits else hits[:2]

    refs = [_card_from_entry(e) for e in selected]
    turn_count = sum(1 for m in history if m["role"] == "user")
    followups = _followups_for(primary_topic, analysis, turn_count)
    related_topics = _related_topics_for(primary_topic, secondary_topics, refs)
    emo_state = _emotion_state(risk_lvl, analysis)

    if risk_lvl == "crisis":
        reply_text = (
            "I'm really glad you told me how painful things feel right now. Please pause and reach out to someone who can be with you or keep you safe—if you are in immediate danger, call **112** (or your local emergency number), or contact **Tele-MANAS at 14416** (free, 24/7) using the helpline card on your screen.\n\n"
            "You do not have to carry this alone. Are you somewhere safe right now, and is there someone nearby you can call or sit with?"
        )
        return {
            "reply": reply_text,
            "topic": primary_topic,
            "risk": risk_lvl,
            "emotion_state": emo_state,
            "analysis": analysis,
            "lang": lang,
            "references": refs,
            "followups": ["Are you somewhere safe right now?", "Who is one person you could call or message right now?"],
            "related_topics": related_topics,
            "source_mode": "safety_policy",
        }

    # Localized native-script support when user writes/selects Hindi, Kannada, Tamil, Telugu, or Malayalam
    code = lang.get("code")
    if lang.get("script") == "native" and code in LOCALE_PHRASES:
        loc = LOCALE_PHRASES[code]
        uname = (" " + user["name"]) if user.get("name") else ""
        if analysis.get("intent") in ("greeting", "gratitude"):
            reply_text = f"{loc['hello'].format(name=uname)}\n\n{loc['followup']}"
            return {
                "reply": reply_text,
                "topic": primary_topic,
                "risk": risk_lvl,
                "emotion_state": emo_state,
                "analysis": analysis,
                "lang": lang,
                "references": [],
                "followups": [loc["followup"], *followups[:2]],
                "related_topics": related_topics,
                "source_mode": "knowledge_engine",
            }
        parts = [loc["empathy"]]
        if refs:
            lead = refs[0]
            parts.append(f"**{lead['concept_title']}** ({lead['topic']}): {lead['explanation']}")
            if lead.get("exercise"):
                parts.append(f"**Reflection exercise:** {lead['exercise']}")
        parts.append(loc["followup"])
        parts.append(loc["note"])
        return {
            "reply": "\n\n".join(parts),
            "topic": primary_topic,
            "risk": risk_lvl,
            "emotion_state": emo_state,
            "analysis": analysis,
            "lang": lang,
            "references": refs,
            "followups": [loc["followup"], *followups[:2]],
            "related_topics": related_topics,
            "source_mode": "knowledge_engine",
        }

    reflection = _reflection_line(clean, analysis, mode, user.get("name", ""), history_topics, turn_count)
    intent = analysis.get("intent", "other")

    if intent in ("greeting", "gratitude"):
        return {
            "reply": f"{reflection}\n\n{followups[0]}",
            "topic": primary_topic,
            "risk": risk_lvl,
            "emotion_state": emo_state,
            "analysis": analysis,
            "lang": lang,
            "references": [],
            "followups": followups,
            "related_topics": related_topics,
            "source_mode": "knowledge_engine",
        }

    parts = [reflection]
    if refs:
        lead = refs[0]
        parts.append(
            f"**{lead['concept_title']}** ({lead['topic']}): {lead['explanation']} "
            f"*(Source: {lead['source_title']}, {lead['author']}, {lead['publication_year']})*"
        )
        if lead.get("exercise"):
            parts.append(f"**Practical reflection:** {lead['exercise']}")
        elif lead.get("example"):
            parts.append(f"**For example:** {lead['example']}")
    else:
        parts.append(
            "I don't have an exact verified entry matching every detail you mentioned, so I won't guess—let's narrow down what feels most important to focus on."
        )

    if risk_lvl == "elevated":
        parts.append(
            "Because things sound especially heavy right now, speaking with someone you trust, a qualified professional, or **Tele-MANAS (14416)** is worth considering."
        )

    if "diagnos" in clean.lower():
        parts.append(
            "*Note: I share general psychology education for self-reflection only and cannot diagnose any condition.*"
        )

    parts.append(followups[0])

    return {
        "reply": "\n\n".join(parts),
        "topic": primary_topic,
        "risk": risk_lvl,
        "emotion_state": emo_state,
        "analysis": analysis,
        "lang": lang,
        "references": refs,
        "followups": followups,
        "related_topics": related_topics,
        "source_mode": "knowledge_engine",
    }
