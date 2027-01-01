# QuadraMinds 5.0 — Technical Architecture

## 1. Architectural Shift
QuadraMinds 5.0 eliminates local LLM dependencies (Ollama, Gemma, Llama) and places a **curated, source-verified Psychology Knowledge Base** and **deterministic hybrid retrieval + NLP pipeline** at the core of the system.

- **Default Mode (`retrieval_only`):** Zero external AI calls, zero GPU/VRAM constraints, 100% grounded citations and practical reflection exercises.
- **Optional Hosted Adapter (`ai/llm_adapter.py`):** Supports any OpenAI-compatible or Anthropic-compatible HTTP endpoint when `QM_LLM_PROVIDER`, `QM_LLM_BASE_URL`, `QM_LLM_API_KEY`, and `QM_LLM_MODEL` are provided via environment variables. Falls back transparently to retrieval mode if unavailable.

## 2. Backend Layers
- **`app.py` & `config.py`:** FastAPI application, `.env` loader, CSRF (`X-QM: 1` + same-origin), security headers, exception logging without user text, and lifespan initialization (`db.init()`, `psychology_kb.ensure_seeded()`, `admin.auto_backup()`).
- **`db.py`:** SQLite (`wal` mode, `foreign_keys = on`), additive schema migrations (`NEW_COLUMNS`), `auth_sessions`, `auth_tokens`, `knowledge_entries`, `knowledge_sources`, `app_errors`, `selfcare_log`, `moods`, `journal`, `threads`, `messages`, `assessments`, `reports`.
- **`engine/psychology_kb.py` & `kb/psychology_kb.json`:** 40+ curated entries across 20 psychology topics, source attribution metadata, and automated citation verification (`verify_source_metadata`).
- **`engine/retrieval.py`:** Preprocessing/stemming, synonym expansion, keyword extraction, field-weighted BM25, unigram+bigram TF-IDF cosine similarity, and optional hosted embedding reranking.
- **`ai/companion_engine.py`:** Intent recognition, 20-topic classification, word-list emotion/sentiment analysis (`ai/nlp.py`), safety screening (`ai/risk.py`), context tracking (prior topics & previously displayed concept IDs), adaptive response assembly, follow-up selection, and structured reference cards.
- **`assess/flow.py`, `assess/report.py`, `assess/export.py`, `engine/scales.py`:** 6-dimension adaptive questioning (`what`, `when`, `impact`, `triggers`, `coping`, `support`), verbatim scale scoring (PHQ-9, GAD-7, PSS-10, ISI), PHQ-9 item 9 crisis floor, strict word-for-word quote verification (`verify()`), and XSS-escaped HTML/JSON export.
- **`engine/mailer.py` & `auth.py`:** `scrypt` password hashing, `HttpOnly` sessions, SHA-256 hashed single-use reset/verification tokens, configurable SMTP (`QM_MAIL_MODE=smtp`), and honest local development mailbox (`QM_MAIL_MODE=dev_outbox`).

## 3. Frontend Architecture (`web/`)
- Zero-build ES module SPA served from `/static`.
- **Styling & Animations (`web/css/app.css`, `web/js/ui.js`):** Glassmorphism theme (lavender, purple, deep navy, light/dark persistence via `localStorage`), ambient `<canvas>` particles, `IntersectionObserver` scroll reveals, loading skeletons, modal transitions, and `@media (prefers-reduced-motion: reduce)` support.
- **Charting (`web/vendor/chart.umd.min.js`):** Locally vendored Chart.js 4.4.7 powering interactive mood, sleep/stress, emotion distribution, weekday average, assessment score history, journal topic, habit, and 8-week wellness activity charts.
- **Security:** All dynamic text uses `document.createTextNode` or strict HTML escaping (`renderMarkdown()` escapes HTML before applying safe inline formatting).
