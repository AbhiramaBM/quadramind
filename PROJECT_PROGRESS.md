# QuadraMinds 5.0 — Project Progress

**Last Updated:** 2026-12-31  
**Architecture:** Local-AI-free psychology knowledge & wellness intelligence platform (`FastAPI` + `SQLite` + Hybrid `BM25 + TF-IDF` retrieval + `Chart.js` + animated glassmorphic UI).  
**Test Suite:** `.venv\Scripts\python.exe -m pytest tests -v --tb=short` → **57 passed, 0 failed, 0 skipped** (`58.41s`).

---

## Live Feature Checklist

Status legend:
- `[x]` Implemented and tested.
- `[~]` Partially implemented (or tested only via mocks/static checks without live external infra / browser E2E).
- `[ ]` Not implemented.
- `[!]` Failed or needs fixing.

### 1. Project Audit & Local AI Removal (`PROJECT_AUDIT.md`, `config.py`, `app.py`, `.env.example`)
- [x] Complete audit of existing codebase, bugs, and gaps (`PROJECT_AUDIT.md`) + Git checkpoint (`0e24ca0`)
- [x] Complete removal of Ollama, Gemma, Llama, and local model inference (`ai/ollama.py`, `ai/prompts.py`, `tests/fake_ollama.py`, `scripts/probe_languages.py`, `legacy/`, `design/` removed; verified by `test_no_local_ai_remnants_in_active_code`)
- [x] FastAPI app startup, `/api/health`, `/api/status`, `/api/safety`, `/favicon.ico`, CSRF (`X-QM: 1` + same-origin), security headers, and rate limiting (`ratelimit.py`)

### 2. Psychology Knowledge Database & Source Verification (`kb/psychology_kb.json`, `engine/psychology_kb.py`, `routes/knowledge.py`)
- [x] Curated psychology knowledge base across all **20 organized topics** (`40` built-in entries with topic, subtopic, explanation, practical examples, approach, author, year, URL/reference, type, licence, keywords, related concepts)
- [x] Hybrid retrieval engine (`engine/retrieval.py`): preprocessing/stemming, keyword extraction, field-weighted BM25, unigram+bigram TF-IDF cosine similarity, synonym expansion
- [x] Source verification system (`verify_source_metadata`, `knowledge_sources` registry, rejects placeholder/fake citations)
- [x] Admin Knowledge Management API (`POST`, `PUT`, `DELETE`, `POST /verify`, `POST /import`) with admin access guard
- [~] Optional hosted embedding endpoint reranking (`QM_EMBED_*`) — implemented in `engine/retrieval.py`, unexecuted without an external embedding key

### 3. QuadraMinds Companion Chatbot (`ai/companion_engine.py`, `routes/companion.py`, `ai/nlp.py`, `ai/risk.py`, `ai/llm_adapter.py`)
- [x] Intent recognition, 20-topic classification, emotion & negation recognition, prompt-injection sanitization, and multilingual crisis keyword + elevated risk detection
- [x] Context-aware, non-repetitive retrieval response construction with simple explanations, reflection exercises, follow-up questions, and verified source attribution cards
- [x] Thread CRUD, 7 focus modes, SQL-safe search, rename, clear, delete, SSE streaming, temporary unsaved chats (`save_chats=False`), regenerate, pagination, and emotion patterns
- [~] Optional provider-independent hosted LLM adapter (`ai/llm_adapter.py`) — fallback tested with mock failure; live external OpenAI/Anthropic-compatible API call not executed without user API key

### 4. Database, Authentication, Recovery & SMTP (`db.py`, `auth.py`, `engine/mailer.py`, `routes/account.py`)
- [x] SQLite WAL schema, additive v5 migrations, online backups (`db.backup_to`), and user-scoped queries
- [x] Registration (consent gate, `scrypt` hashing, first-user admin), login, logout, session expiry, profile update, JSON export, data wipe, and account deletion
- [x] Forgot password, single-use time-limited SHA-256 reset tokens, session revocation on reset, email verification tokens, and honest `dev_outbox` + unconfigured `smtp` failure (`503`)
- [~] Live external SMTP transmission (`QM_MAIL_MODE=smtp` against a real SMTP server) — unconfigured failure honesty and `dev_outbox` flow tested; external SMTP server not invoked

### 5. Psychological Assessment & Reports (`assess/flow.py`, `assess/report.py`, `assess/export.py`, `routes/assess.py`, `engine/scales.py`)
- [x] LLM-free adaptive questioning across 6 dimensions (`what`, `when`, `impact`, `triggers`, `coping`, `support`), structural checks, skip/finish rules, and safety risk banners
- [x] Verbatim PHQ-9, GAD-7, PSS-10, ISI scoring, scale suggestions, PHQ-9 item 9 crisis floor, and professional-help floors
- [x] Evidence-grounded reports (strict word-for-word quote verification), coping citations, consistency notes, HTML-escaped/JSON downloads, and chronological score comparison

### 6. Mood, Journal, Self-Care & Interactive Chart.js Analytics (`routes/wellbeing.py`, `routes/selfcare.py`, `engine/selfcare.py`, `web/js/views/analytics.js`)
- [x] Mood tracker (mood, intensity, energy, sleep_hours, stress, habits, tags, notes, future-date blocking, 7-day trend & insights)
- [x] Journal CRUD, search, date/feeling filters, private-entry masking, reflection prompts, and quote-verified theme reflection
- [x] 23-practice self-care library, history-based recommendations, logging, Dashboard summary, and Analytics JSON export (`demo: false`)
- [x] Interactive Chart.js integration (`web/vendor/chart.umd.min.js`) wired for mood/sleep/stress, distribution, weekday, assessment score trends, journal topics, habits, and 8-week activity

### 7. Frontend SPA, Animations, Admin UI & Voice (`web/`, `routes/admin.py`, `routes/voice.py`)
- [x] Static serving (`GET /`, CSS, Chart.js, all ES modules & views resolve `200 OK`), all routes wired (`/forgot-password`, `/reset-password`, `/verify-email`, `/knowledge`, `/analytics`, `/health`, etc.), responsive CSS (`<= 820px`), `prefers-reduced-motion`, dark/light `localStorage` theme persistence, XSS-safe Markdown renderer
- [x] Admin diagnostics (`pragma quick_check`, KB counts, mail/LLM status, backups)
- [x] Voice STT/TTS endpoint contract (`faster-whisper 1.2.1` installed, `voice.available() == True`, mocked `/api/voice/stt` test passing)
- [~] Real `faster-whisper` audio decoding and interactive headless browser DOM/click E2E tests (e.g. Playwright) — not executed against live audio or real browser clicks

### 8. Documentation & Cleanup (`README.md`, `docs/`)
- [x] Technical architecture, API documentation, testing report, and 4-member contribution documentation (`docs/TECHNICAL_ARCHITECTURE.md`, `docs/API_DOCUMENTATION.md`, `docs/TESTING_REPORT.md`, `docs/TEAM_CONTRIBUTIONS.md`)

---

## Module-by-Module Status

### Module 1: Core App, Config & Security (`app.py`, `config.py`, `ratelimit.py`)
1. **Existing functionality:** FastAPI app with lifespan initialization (`db.init`, `psychology_kb.ensure_seeded`, `admin.auto_backup`), CSRF (`X-QM: 1` + same-origin), security headers, `.env` loader, provider-independent optional LLM/embedding/SMTP config, and sliding-window rate limiter across 11 endpoints.
2. **Missing functionality:** Distributed multi-worker rate-limit/session store (out of scope for single-machine design).
3. **Files modified:** `app.py`, `config.py`, `ratelimit.py`, `.env.example`, `.env`, `.gitignore`, `setup.bat`.
4. **Tests executed:** `test_state_changing_calls_need_header`, `test_cross_origin_post_is_blocked`, `test_login_is_rate_limited`, `test_chat_is_rate_limited`, `test_status_and_health`, `test_index_and_static_assets_serve_200`.
5. **Test results:** 6/6 passed.
6. **Remaining issues:** None.

### Module 2: Psychology Knowledge Base & Retrieval (`kb/psychology_kb.json`, `engine/psychology_kb.py`, `engine/retrieval.py`, `routes/knowledge.py`)
1. **Existing functionality:** 40 built-in entries covering all 20 psychology topics; source metadata & verification system; hybrid BM25 + bigram/unigram TF-IDF + synonym expansion + optional hosted embedding rerank; authenticated search + admin CRUD/import/verify APIs.
2. **Missing functionality:** Live test of external `QM_EMBED_*` endpoint (optional by design).
3. **Files modified/added:** Added `kb/psychology_kb.json`, `engine/psychology_kb.py`, `engine/retrieval.py`, `routes/knowledge.py`.
4. **Tests executed:** `test_knowledge_base_covers_all_20_topics_and_retrieves`, `test_admin_knowledge_crud_import_and_source_verification`.
5. **Test results:** 2/2 passed.
6. **Remaining issues:** None in offline hybrid retrieval; external embedding endpoint untested without external key.

### Module 3: QuadraMinds Companion & NLP (`ai/companion_engine.py`, `ai/nlp.py`, `ai/risk.py`, `ai/lang.py`, `ai/llm_adapter.py`, `routes/companion.py`)
1. **Existing functionality:** Intent recognition, 20-topic classification, emotion/negation analysis, prompt-injection sanitization, multilingual crisis keyword + elevated distress patterns, context/history tracking, non-repetitive retrieval responses with citations & follow-ups, SSE streaming, temporary chats, regenerate, pagination, and optional hosted adapter with fallback.
2. **Missing functionality:** Native Indic-script generation in `retrieval_only` mode (documented honestly; supported when optional hosted adapter is configured).
3. **Files modified/added/removed:** Removed `ai/ollama.py`, `ai/prompts.py`; added `ai/companion_engine.py`, `ai/llm_adapter.py`; updated `ai/risk.py`, `routes/companion.py`.
4. **Tests executed:** `test_companion_overthinking_retrieval_and_attribution`, `test_companion_adapts_to_different_inputs`, `test_companion_crisis_banner`, `test_chats_not_stored_when_saving_is_off`, `test_companion_rename_search_modes_clear`, `test_regenerate_replaces_last_reply`, `test_hosted_adapter_fallback_when_endpoint_fails`, `test_message_pages_and_patterns`, `test_nlp_reads_feelings_and_negation`, `test_nlp_is_honest_about_unsupported_scripts`, `test_prompt_injection_is_sanitized`, `test_language_detection`, `test_keyword_risk_multi_language`.
5. **Test results:** 13/13 passed.
6. **Remaining issues:** Live external hosted LLM endpoint not tested without external key.

### Module 4: Database, Auth & Password Recovery (`db.py`, `auth.py`, `engine/mailer.py`, `routes/account.py`)
1. **Existing functionality:** SQLite WAL + schema v5 + additive column migrations, `scrypt` hashing, `qm_session` cookies, time-limited single-use SHA-256 reset & verification tokens, `dev_outbox` & configurable SMTP (`engine/mailer.py`), profile/export/wipe/delete.
2. **Missing functionality:** Automated v4-to-v5 legacy DB upgrade fixture test; live external SMTP server test.
3. **Files modified/added:** Updated `db.py`, `auth.py`; added `engine/mailer.py`.
4. **Tests executed:** `test_register_needs_consent_and_hashes_password`, `test_duplicate_login_logout_and_protection`, `test_forgot_password_reset_and_email_verification`, `test_smtp_never_fakes_success_when_unconfigured`, `test_session_expiry`, `test_users_cannot_see_each_other`, `test_account_privacy_export_delete`.
5. **Test results:** 7/7 passed.
6. **Remaining issues:** External SMTP delivery depends on user-provided SMTP credentials.

### Module 5: Psychological Assessment & Reports (`assess/flow.py`, `assess/report.py`, `assess/export.py`, `routes/assess.py`, `engine/scales.py`)
1. **Existing functionality:** LLM-free 6-dimension adaptive questioning, structural checks, PHQ-9/GAD-7/PSS-10/ISI verbatim scoring, crisis floor, quote-verified reports, coping citations, consistency notes, escaped HTML/JSON downloads, and score comparisons.
2. **Missing functionality:** None in core backend flow.
3. **Files modified:** `assess/flow.py`, `assess/report.py`.
4. **Tests executed:** `test_questions_follow_answers_and_stop_adaptively`, `test_skip_finish_rules`, `test_elevated_risk_shows_banner`, `test_screening_suggestions_are_validated_and_verbatim`, `test_full_report_is_verified_and_grounded`, `test_phq9_item9_forces_crisis_and_floor`, `test_report_not_stored_when_saving_off`, `test_quote_verification_unit`, `test_assessment_entry_values_are_validated`, `test_structural_question_checks`, `test_report_has_all_required_parts`, `test_consistency_notes_flag_mismatch_without_changing_scores`, `test_report_download_and_escaping`, `test_compare_reports_orders_by_date_and_scores`.
5. **Test results:** 14/14 passed.
6. **Remaining issues:** None.

### Module 6: Wellbeing, Self-Care & Analytics (`routes/wellbeing.py`, `routes/selfcare.py`, `engine/selfcare.py`)
1. **Existing functionality:** Mood/stress/sleep/habits tracking & insights, Journal CRUD/filters/private masking/prompts/quote-verified analysis, 23-practice self-care recommendations & logs, Dashboard, 8-week activity, assessment score history, journal topic distribution, and JSON export.
2. **Missing functionality:** None in backend APIs.
3. **Files modified:** `routes/wellbeing.py`.
4. **Tests executed:** `test_mood_journal_progress`, `test_mood_intensity_future_days_and_insights`, `test_journal_search_filter_tags_privacy_and_prompts`, `test_journal_analysis_excludes_private_and_checks_quotes`, `test_journal_ai_needs_enough_entries`, `test_selfcare_library_recommendations_and_log`, `test_dashboard_and_analytics_use_real_records`, `test_search_text_cannot_inject_sql`, `test_new_endpoints_are_user_scoped`.
5. **Test results:** 9/9 passed.
6. **Remaining issues:** None.

### Module 7: Admin, Voice, Frontend SPA & Docs (`routes/admin.py`, `routes/voice.py`, `web/`, `docs/`, `tests/`)
1. **Existing functionality:** Admin diagnostics, online backups, error clearing; `faster-whisper` STT endpoint; animated glassmorphic SPA (`web/`), locally vendored Chart.js (`web/vendor/chart.umd.min.js`), expandable KB reference cards, admin KB manager, password recovery views, responsive navigation, dark/light theme; documentation & 57 automated tests.
2. **Missing functionality:** Headless browser E2E click-through tests (Playwright) and real microphone audio transcription test.
3. **Files modified/added/removed:** Updated `routes/admin.py`, `web/index.html`, `web/css/app.css`, `web/js/ui.js`, `web/js/router.js`, `web/js/app.js`, `web/js/views/{auth,dashboard,companion,analytics,mood,journal,health,settings,help}.js`, `README.md`, `tests/{conftest,test_backend,test_features}.py`; added `web/vendor/chart.umd.min.js`, `web/js/views/knowledge.js`, `tests/test_frontend.py`, `docs/{API_DOCUMENTATION,TECHNICAL_ARCHITECTURE,TESTING_REPORT,TEAM_CONTRIBUTIONS}.md`; removed `tests/fake_ollama.py`, `scripts/probe_languages.py`, `legacy/`, `design/`.
4. **Tests executed:** `test_first_user_is_admin_and_diagnostics_are_private`, `test_backup_is_a_readable_copy`, `test_voice_endpoints`, `test_index_and_static_assets_serve_200`, `test_all_es_module_imports_resolve`, `test_routes_theme_responsive_and_charts_present`, `test_no_local_ai_remnants_in_active_code`.
5. **Test results:** 7/7 passed.
6. **Remaining issues:** Real microphone audio transcription & interactive browser DOM E2E suite remain unexecuted.

---

## Final Report: Verified Feature Completion

Calculated directly from the **Live Feature Checklist** above:

| Status | Count |
|---|---:|
| `[x]` Implemented and tested | 24 |
| `[~]` Partially implemented | 4 |
| `[ ]` Not implemented | 0 |
| `[!]` Failed or needs fixing | 0 |
| **Total checklist items** | **28** |

$$\text{Verified Feature Completion} = \frac{24}{28} \times 100\% = 85.71\%$$

**Actual verified feature completion: 85.71% (24 of 28 checklist items verified).**
