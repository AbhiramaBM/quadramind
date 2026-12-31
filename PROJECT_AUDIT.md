# QuadraMinds — Existing Project Audit (`PROJECT_AUDIT.md`)

**Audit Date:** 2026-12-31  
**Audited Baseline:** QuadraMinds 5.0 (`HEAD` commit `17cc944` + working tree updates)  
**Purpose:** Complete audit of existing modules, dependencies, bugs, gaps, and preservation targets prior to removing the local Ollama/Gemma architecture and rebuilding QuadraMinds around a curated psychology knowledge base, retrieval-based companion, password recovery, Chart.js analytics, and animated UI.

---

## 1. Executive Summary

QuadraMinds 5.0 currently has a solid FastAPI + SQLite (`wal`, parameterized queries, `scrypt` auth, CSRF `X-QM` + same-origin middleware, rate limiting) backend with 53/55 passing tests against a mock Ollama (`tests/fake_ollama.py`). However, **all conversational, assessment-question, journal-analysis, and report-generation intelligence is tightly coupled to a local Ollama server (`gemma3:4b`)**, which violates the new architecture requirement and leaves the app non-functional for AI features whenever Ollama is stopped or too slow for low-VRAM hardware.

---

## 2. Working Features (Preserve & Build Upon)

| Area | Files | Notes |
|---|---|---|
| Core HTTP, Security & Rate Limiting | `app.py`, `config.py`, `ratelimit.py` | CSRF `X-QM: 1` + `Origin` check, `Cache-Control: no-store`, `X-Content-Type-Options`, `Referrer-Policy`, sliding-window rate limits. |
| SQLite Schema & Online Backups | `db.py` | WAL mode, `foreign_keys = on`, `SCHEMA` + `SCHEMA_V5`, additive `NEW_COLUMNS` migrations, `backup_to()`, `app_settings`, `app_errors`. |
| Authentication & Admin Guard | `auth.py` | `scrypt` password hashing, `qm_session` HttpOnly cookie, 14-day expiry, first-user `is_admin=1`, `require_admin`. |
| Account Privacy & Export | `routes/account.py` | Profile update, password change, JSON export (excludes `pw_hash`), content wipe, cascading account delete. |
| Local Word-List NLP & Language Detection | `ai/lang.py`, `ai/nlp.py`, `ai/risk.py` (`keyword`) | Script detection across 8 Indic scripts; word-list emotions/negation/sentiment/intent (`nlp.py`); multilingual crisis keyword safety net (`risk.keyword`). |
| Validated Screening Scales & Scoring | `kb/scales.json`, `engine/scales.py`, `engine/safety.py` | Verbatim PHQ-9, GAD-7, PSS-10, ISI with reverse scoring, bands, cutoffs, PHQ-9 item 9 crisis floor, and verified helplines (`kb/helplines.json`). |
| BM25 Retrieval & Self-Care Library | `engine/kb.py`, `engine/selfcare.py`, `kb/selfcare.json`, `routes/selfcare.py` | Working BM25 index (`engine/kb.py`) and 23-practice self-care library with history-matched recommendation reasons. |
| Mood, Journal, Dashboard & Analytics | `routes/wellbeing.py` | Mood check-ins (1–5, intensity/energy/sleep, tags, 7-day trend), Journal CRUD/search/private masking, Dashboard & 8-week Analytics. |
| Report Export & Comparison | `assess/export.py`, `routes/assess.py` | HTML-escaped report export, JSON export, chronological score/finding comparison. |
| Admin Diagnostics & Backups | `routes/admin.py` | `pragma quick_check`, disk usage, manual/auto backups (`BACKUP_KEEP=10`), error log viewer. |
| Voice STT/TTS Plumbing | `routes/voice.py`, `web/js/voice.js` | `faster-whisper` upload endpoint (25 MB cap, temp-file cleanup) + browser `speechSynthesis` & `MediaRecorder` / Web Speech fallback. |

---

## 3. Local AI Dependencies to Remove (Target for Phase 2)

| File / Component | Local AI Coupling Found | Action |
|---|---|---|
| `ai/ollama.py` | Entire module talks to local Ollama (`127.0.0.1:11434`, `gemma3:4b`, `/api/chat`, `/api/tags`, `/api/chat` NDJSON streaming). | **Remove**; replace with provider-independent optional hosted adapter (`ai/llm_adapter.py`) + deterministic retrieval companion (`ai/companion_engine.py`). |
| `ai/prompts.py` | Ollama `TASK:` prompts (`COMPANION`, `NEXT_Q`, `INSTRUMENTS`, `REPORT_ITEMS`, `REPORT_SUMMARY`, `JOURNAL`) tailored to local `gemma3:4b`. | **Replace / refactor** into structured response templates + optional hosted-LLM prompt layer. |
| `ai/risk.py` | Calls `ollama.chat_json` for elevated risk classification. | **Refactor** to use rule/NLP + retrieval/scoring signals natively (and optional hosted LLM only if configured). |
| `assess/flow.py` & `assess/report.py` | Calls `ollama.chat_json` for next question, screening instrument selection, report items, and report summary; fails with 503 if Ollama is unavailable. | **Rebuild** to work natively using rule/NLP/KB-driven adaptive questioning, symptom-to-scale matching, and evidence-grounded report assembly (plus optional hosted adapter if configured). |
| `routes/companion.py` | Calls `ollama.stream`; `_stream_reply` yields `ollama_down` error when local model is absent. | **Replace** with new **QuadraMinds Companion** retrieval + context engine (`ai/companion_engine.py`). |
| `routes/wellbeing.py` | `POST /api/journal/analyze` calls `ollama.chat_json`. | **Refactor** to perform local NLP + KB theme/pattern reflection (with optional hosted enhancement when configured). |
| `routes/admin.py` & `app.py` | `/api/status`, `/api/admin/diagnostics`, `PUT /api/admin/model` manage `ollama.health()` and `gemma3:4b` model selection. | **Refactor** to report Knowledge Base & optional hosted LLM adapter health, and add Knowledge Base management APIs. |
| `config.py` & `.env.example` | `QM_OLLAMA_URL`, `QM_MODEL=gemma3:4b`, `QM_OLLAMA_TIMEOUT`, `QM_NUM_CTX`. | **Remove** Ollama/Gemma settings; add provider-independent optional hosted LLM & SMTP settings. |
| `setup.bat`, `README.md`, `scripts/probe_languages.py` | Instructs users to install Ollama and `ollama pull gemma3:4b`; probes Ollama models. | **Update** setup/docs; remove Ollama instructions and obsolete `probe_languages.py` local model probe (or replace with KB/NLP check). |
| `tests/fake_ollama.py` | Mock Ollama server for `pytest`. | **Remove** once Ollama is removed and tests exercise the real KB + retrieval companion + optional mock hosted adapter. |
| `web/js/views/dashboard.js`, `companion.js`, `health.js`, `help.js` | `aiNotice()` banner tells users to install Ollama & run `ollama pull`; `companion.js` says "AI running on this computer". | **Update** UI copy, status notices, and System Health/Admin KB views. |

---

## 4. Existing Knowledge Resources & Assessment Gaps

1. **Limited Knowledge Base (`kb/concepts.json`, `kb/sources.json`, `kb/selfcare.json`):**
   - `kb/concepts.json` currently has only **20 entries** focused narrowly on 5 assessment domains (`lowMood`, `anxiety`, `burnout`, `sleepDebt`, `acuteDistress`) and lacks required fields (`topic`, `subtopic`, `practical_examples`, `approach`, `source_url`, `publication_type`, `licence`, `keywords`, `related_concepts`).
   - `kb/sources.json` has 13 entries and lacks URLs, publication types, and structured licence fields.
   - Missing 20 organized psychology topics (Cognitive psychology, Behavioural psychology, Emotional regulation, Anxiety education, Depression education, Stress management, Self-esteem, Overthinking, Cognitive distortions, Sleep psychology, Motivation, Social psychology, Relationships, Mindfulness, CBT, DBT, ACT, Coping strategies, Grief and emotional adjustment, Personal development).
   - No Knowledge Base CRUD / import / search / source-verification admin UI or API exists.
2. **Assessment Engine (`assess/flow.py`, `assess/report.py`):**
   - PHQ-9, GAD-7, PSS-10, ISI scoring in `engine/scales.py` is solid and deterministic, **but** adaptive follow-up questions and report generation fail completely without Ollama (`503`).
   - Assessment score trends over time are not yet rendered with interactive Chart.js graphs.

---

## 5. Broken Routes, Bugs, Incomplete Modules & Integration Problems

1. **Broken / Failing Tests on Windows (`tests/test_backend.py`, `tests/test_features.py`):**
   - `test_ai_down_gives_clear_error` and `test_errors_are_logged_without_content` fail on Windows because `httpx.AsyncClient(base_url="http://127.0.0.1:9", timeout=2)` hits `TimeoutException` (`2s`) before Windows finishes TCP SYN retries (`~3.1s` for `ConnectError`).
2. **Missing Forgot-Password / Password Recovery & SMTP:**
   - `auth.py` has no forgot-password, reset-token generation, email verification, or password-reset API/UI.
   - No SMTP configuration or local dev email outbox/preview mechanism exists.
3. **Companion Chat & UI Limitations (`routes/companion.py`, `web/js/views/companion.js`):**
   - No message timestamps displayed in chat bubbles.
   - No Markdown rendering (plain `textContent` only).
   - No expandable Psychology Reference Cards (concept, explanation, example, source, author, related topic) or related topic suggestions.
   - No context-aware clickable follow-up question chips.
   - `web/js/views/companion.js:84` clears `bot.body.textContent = ""` without preserving non-streaming fallback smoothly; copy/regenerate/stop exist, but responses come solely from Ollama.
4. **Home Dashboard & Animations (`web/js/views/dashboard.js`, `web/css/app.css`):**
   - Functional but minimal layout; lacks premium glassmorphism, lavender/purple/deep-navy palette, hero psychology graphic, background particles/floating gradients, loading skeletons, modal/page transitions, reduced-motion & scroll animations, notifications popover, or direct "Explore Psychology" knowledge section.
5. **Analytics & Charts (`web/js/ui.js`, `web/js/views/analytics.js`, `reports.js`):**
   - `web/js/ui.js` uses hand-rolled minimal SVG charts without interactive hover tooltips, Chart.js animations, assessment score comparison charts, journal topic/frequency charts, or sleep/stress/habit tracking charts.
   - No explicit `DEMO DATA` labeling helper or analytics export button.
6. **Frontend/Backend Integration Gaps:**
   - `app.py` serves `GET /favicon.ico` as `404` (visible in `task-264.log`).
   - `web/js/views/` has zero automated frontend tests.
7. **Unused / Legacy / Duplicate Files:**
   - `legacy/index-4stage-rules.html` and `legacy/test_engine_rules.py` (abandoned v4 rule-based prototype).
   - `design/` (`Psyche___*.html` mockups and `prompt.txt`, ~345 KB of unused static mockup HTML).
   - `PROJECT_PROGRESS.md` tracks build progress (keep updated), while `.pytest_cache` / `data/` should remain gitignored.

---

## 6. Security & Privacy Audit

- **Strong existing controls:** `scrypt` hashing, `HttpOnly` `SameSite=Lax` cookies, SHA-256 hashed session tokens, parameterized SQLite queries, `X-QM: 1` + same-origin check, HTML-escaped report downloads, private journal exclusion, per-user row scoping, rate limiting, no-content error logs.
- **Additions required:**
  - Time-limited cryptographic tokens (`secrets.token_urlsafe`, SHA-256 hashed in DB, single-use expiry) for forgot-password & optional email verification.
  - Prompt-injection sanitization / input guarding for any optional hosted LLM adapter and safe Markdown rendering in frontend (strict escaping + whitelist formatting so XSS is impossible).
  - Real SMTP error reporting (never claim an email was sent if SMTP failed or is unconfigured).
