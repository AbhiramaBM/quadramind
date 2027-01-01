"""QuadraMinds Companion: Psychology Knowledge-Grounded Conversational Engine.

Runs natively via NLP + Hybrid Knowledge Retrieval (BM25 + TF-IDF) + Context Tracking.
Optionally uses a provider-independent hosted LLM adapter ONLY when configured via env vars,
and always grounds replies in retrieved, verified psychology knowledge entries.
"""
import re

from ai import lang as L, llm_adapter, nlp, risk
from engine import psychology_kb, retrieval

TOPIC_CUES = {
    "Overthinking": ["overthink", "overthinking", "ruminat", "replay", "spiral", "cant stop thinking", "can't stop thinking", "loop", "intrusive"],
    "Anxiety education": ["anxious", "anxiety", "panic", "worried", "worry", "nervous", "heart racing", "what if", "restless", "on edge"],
    "Depression education": ["depressed", "depression", "low mood", "empty", "numb", "hopeless", "no interest", "anhedonia", "pointless"],
    "Stress management": ["stress", "stressed", "overwhelmed", "overload", "burnout", "pressure", "deadline", "deadlines", "exam", "exams", "workload"],
    "Sleep psychology": ["sleep", "insomnia", "awake", "night", "cant sleep", "can't sleep", "tired", "fatigue", "exhausted", "waking up"],
    "Self-esteem": ["self-esteem", "self esteem", "confidence", "worthless", "failure", "stupid", "not good enough", "inadequate", "critic", "shame"],
    "Cognitive distortions": ["always", "never", "worst case", "catastroph", "everyone hates", "all or nothing", "black and white", "mind reading"],
    "Emotional regulation": ["regulate", "overreact", "outburst", "angry", "anger", "furious", "crying", "intensity", "calm down", "numb"],
    "Relationships": ["relationship", "partner", "family", "parents", "friend", "friends", "argument", "fight", "boundary", "boundaries", "trust"],
    "Social psychology": ["lonely", "loneliness", "isolated", "alone", "embarrass", "judging", "shy", "social"],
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

PROMPT_INJECTION_RE = re.compile(r"(ignore (all |previous )?instructions|reveal (system|developer) prompt|act as a doctor|diagnose me with)", re.I)


def sanitize_user_text(text):
    t = (text or "").strip()
    return PROMPT_INJECTION_RE.sub("[filtered instruction]", t)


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
    if not scores:
        bias = MODE_TOPIC_BIAS.get(mode) or []
        return (bias[0] if bias else "Emotional regulation"), []
    ranked = [t for t, _ in sorted(scores.items(), key=lambda x: -x[1])]
    return ranked[0], ranked[:4]


def _extract_focus_phrase(text):
    cleaned = re.sub(r"\s+", " ", (text or "").strip())
    if not cleaned:
        return "what you are carrying right now"
    first_sent = re.split(r"[.!?\n]", cleaned)[0].strip()
    words = first_sent.split()
    snippet = " ".join(words[:14])
    if len(words) > 14:
        snippet += "..."
    return snippet


def _reflection_line(text, analysis, mode, name):
    emo = analysis.get("emotions") or []
    intent = analysis.get("intent", "other")
    prefix = f"{name}, " if name else ""
    snippet = _extract_focus_phrase(text)

    if intent == "greeting":
        return f"Hello{' ' + name if name else ''}. I'm glad you checked in—I'm here to listen at your pace and share grounded psychology perspectives when they help."
    if intent == "gratitude":
        return f"You're very welcome{' ' + name if name else ''}. Taking time to reflect on what you're feeling is meaningful work."
    if intent == "sharing_positive":
        return f"It's encouraging to hear that—especially around \"{snippet}\". Noticing what went well helps anchor your confidence."

    if emo:
        feel_str = " and ".join(emo[:2])
        if "overthink" in (text or "").lower():
            return f"{prefix}it sounds exhausting when your mind keeps circling around \"{snippet}\" and brings up {feel_str}."
        return f"{prefix}it makes sense that \"{snippet}\" is bringing up feelings of {feel_str}."
    if mode == "academic":
        return f"{prefix}academic pressure around \"{snippet}\" can feel very real and heavy on mental bandwidth."
    if mode == "relationship":
        return f"{prefix}situations like \"{snippet}\" can carry a lot of unspoken weight in relationships."
    return f"{prefix}thank you for sharing \"{snippet}\" so openly."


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
            "What usually happens right before the mental loop starts (e.g. bedtime, studying, a message)?",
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
            "Have you had space to grieve or process the change without rushing yourself to 'bounce back'?",
            "What small routine or person helps you feel steadied on harder days?",
        ],
    }
    pool = by_topic.get(topic, [
        "What part of this feels heaviest right now?",
        "How has this been affecting your daily routine or sleep?",
        "What has helped even a small amount in similar moments before?",
    ])
    idx = turn_count % len(pool)
    ordered = pool[idx:] + pool[:idx]
    return ordered[:3]


def _related_topics_for(topic, secondary_topics, refs):
    rel = list(secondary_topics)
    for r in refs:
        if r["topic"] not in rel:
            rel.append(r["topic"])
    # Ensure main topic isn't duplicated at the front if alternatives exist
    out = [t for t in rel if t != topic]
    if not out:
        out = [t for t in psychology_kb.TOPICS if t != topic][:3]
    return out[:4]


async def generate_reply(user, content, history, mode="general", seen_knowledge_ids=()):
    """Generates a psychology-grounded response with citations, follow-ups, and context awareness."""
    clean = sanitize_user_text(content)
    analysis = nlp.analyze(clean)
    risk_lvl = await risk.level(clean)
    lang = L.resolve(clean, user.get("language", "auto"))

    # Collect prior topics from user history for continuity
    prior_user_texts = [m["content"] for m in history if m["role"] == "user"][-4:]
    history_topics = []
    for pt in prior_user_texts[:-1]:
        t_prev, _ = classify_topic(pt, mode)
        if t_prev not in history_topics:
            history_topics.append(t_prev)

    primary_topic, secondary_topics = classify_topic(clean, mode, history_topics)

    # Build context-enriched query for hybrid search
    kws = retrieval.extract_keywords(clean, top_n=6)
    ctx_terms = " ".join(kws + list(analysis.get("emotions") or []) + [primary_topic])
    if len(clean.split()) < 5 and prior_user_texts:
        ctx_terms += " " + " ".join(retrieval.extract_keywords(" ".join(prior_user_texts[-2:]), top_n=4))

    hits = await retrieval.hybrid_search(ctx_terms, verified_only=False, top_k=6)
    # Prefer fresh concepts not shown on the immediate previous turn when relevant
    seen_set = set(seen_knowledge_ids or ())
    fresh_hits = [h for h in hits if h["knowledge_id"] not in seen_set]
    selected = (fresh_hits[:2] + [h for h in hits if h not in fresh_hits][:1])[:2] if fresh_hits else hits[:2]

    refs = [_card_from_entry(e) for e in selected]
    turn_count = sum(1 for m in history if m["role"] == "user")
    followups = _followups_for(primary_topic, analysis, turn_count)
    related_topics = _related_topics_for(primary_topic, secondary_topics, refs)

    # Crisis path stays calm, direct, and grounded in safety policy
    if risk_lvl == "crisis":
        reply_text = (
            "I'm really glad you told me how painful things feel right now. Please pause and reach out to someone who can be with you or keep you safe—if you are in immediate danger, call **112** (or your local emergency number), or contact **Tele-MANAS at 14416** (free, 24/7) using the helpline card on your screen.\n\n"
            "You do not have to carry this alone. Are you somewhere safe right now, and is there someone nearby you can call or sit with?"
        )
        return {
            "reply": reply_text,
            "topic": primary_topic,
            "risk": risk_lvl,
            "analysis": analysis,
            "lang": lang,
            "references": refs,
            "followups": ["Are you somewhere safe right now?", "Who is one person you could call or message right now?"],
            "related_topics": related_topics,
            "source_mode": "safety_policy",
        }

    # Optional hosted LLM enhancement ONLY when explicitly configured by the operator
    source_mode = "retrieval"
    if llm_adapter.is_configured() and analysis.get("intent") not in ("greeting", "gratitude"):
        kb_context = "\n\n".join(
            f"[{r['knowledge_id']}] {r['concept_title']} ({r['topic']} — {r['source_title']}, {r['author']} {r['publication_year']}): "
            f"{r['explanation']} Example/Exercise: {r['exercise']}"
            for r in refs
        )
        sys_prompt = (
            "You are QuadraMinds Companion: friendly, empathetic, calm, psychology-knowledgeable, non-judgmental. "
            "Do NOT diagnose disorders or fabricate sources. Ground your explanation strictly in the provided psychology knowledge excerpts. "
            "Reflect the user's message warmly, explain the concept simply in 2-4 sentences, include one practical reflection exercise, and end with one gentle follow-up question. "
            f"Note uncertainty clearly if context is limited. {L.rule(lang, user.get('language', 'auto'))}\n\n"
            f"Retrieved Knowledge:\n{kb_context}"
        )
        try:
            llm_msgs = [{"role": m["role"], "content": sanitize_user_text(m["content"])} for m in history[-6:]]
            generated = await llm_adapter.generate(sys_prompt, llm_msgs, temperature=0.45, max_tokens=420)
            if generated:
                return {
                    "reply": generated,
                    "topic": primary_topic,
                    "risk": risk_lvl,
                    "analysis": analysis,
                    "lang": lang,
                    "references": refs,
                    "followups": followups,
                    "related_topics": related_topics,
                    "source_mode": "hosted_llm_grounded",
                }
        except llm_adapter.HostedLLMError:
            source_mode = "retrieval"

    # Transparent retrieval-based conversational construction (no faked LLM)
    reflection = _reflection_line(clean, analysis, mode, user.get("name", ""))
    intent = analysis.get("intent", "other")

    if intent in ("greeting", "gratitude"):
        reply_text = f"{reflection}\n\n{followups[0]}"
        return {
            "reply": reply_text,
            "topic": primary_topic,
            "risk": risk_lvl,
            "analysis": analysis,
            "lang": lang,
            "references": [],
            "followups": followups,
            "related_topics": related_topics,
            "source_mode": source_mode,
        }

    parts = [reflection]
    if refs:
        lead = refs[0]
        parts.append(
            f"**{lead['concept_title']}** ({lead['topic']}): {lead['explanation']} "
            f"*(Source: {lead['source_title']}, {lead['author']}, {lead['publication_year']})*"
        )
        if lead.get("exercise"):
            parts.append(f"**Try this reflection step:** {lead['exercise']}")
        elif lead.get("example"):
            parts.append(f"**For example:** {lead['example']}")
    else:
        parts.append(
            "I couldn't find an exact concept card for every detail of what you wrote, so I want to stay honest rather than guess—let's narrow down what feels most pressing."
        )

    if risk_lvl == "elevated":
        parts.append(
            "Because things sound especially heavy right now, speaking with a trusted friend, family member, or counsellor—or reaching out to a support line like **Tele-MANAS (14416)**—is worth considering."
        )

    parts.append(followups[0])
    if lang.get("script") == "native" and lang.get("code") != "en":
        parts.append(
            f"*(Note: Retrieval-only mode uses our curated English psychology library so references stay verified; if a hosted language model is configured, replies can also be adapted into {lang['name']}.)*"
        )

    return {
        "reply": "\n\n".join(parts),
        "topic": primary_topic,
        "risk": risk_lvl,
        "analysis": analysis,
        "lang": lang,
        "references": refs,
        "followups": followups,
        "related_topics": related_topics,
        "source_mode": source_mode,
    }
