# QuadraMind 5.0 — Project Progress

**Last Updated:** 2026-12-31  
**Environment:** Windows 11 (`Python 3.12.10` in `.venv`), `Ollama 0.40.25` (`gemma3:4b` installed locally), `faster-whisper 1.2.1` installed  
**Verification Scope:** FastAPI server live HTTP checks (`/`, `/api/health`, `/api/safety`, Ollama `/api/tags`) and `pytest tests -v` (55 tests run against `tests/fake_ollama.py`). Live `gemma3:4b` inference, live `faster-whisper` audio transcription, CLI scripts, and browser UI flows have **not** been executed in automated tests.

---

## Live Feature Checklist

Status legend:
- `[x]` Implemented and tested.
- `[~]` Partially implemented (or implemented in code without real-dependency / UI test coverage).
- `[ ]` Not implemented.
- `[!]` Failed or needs fixing.

### 1. Core App, Config & Middleware (`app.py`, `config.py`, `ratelimit.py`)
- [x] FastAPI app startup (`db.init()`, `admin.apply_settings()`, `admin.auto_backup()`), `/api/health`, `/api/status`, `/api/safety`, static file serving
- [x] CSRF guard (`X-QM: 1` header + same-origin check) and security response headers (`Cache-Control: no-store`, `X-Content-Type-Options`, `Referrer-Policy`)
- [x] In-memory sliding-window rate limiter (`ratelimit.py`)
- [x] `.env` configuration loader (`config.py`)
- [!] Error logging (`app_errors` / `ollama_down`) on Windows loopback (`test_errors_are_logged_without_content` failed: `timeout` logged after 2s instead of `ollama_down`)

### 2. Database & Migrations (`db.py`)
- [x] SQLite WAL initialization, `SCHEMA_V5` tables/indexes, `NEW_COLUMNS` migration, and first-user admin promotion
- [x] Online SQLite backup (`db.backup_to`)
- [ ] Automated migration test verifying upgrade from a pre-existing v4 database fixture

### 3. Authentication & Sessions (`auth.py`)
- [x] User registration (email validation, consent gate, `scrypt` password hashing, first-user admin assignment)
- [x] Login, duplicate-email rejection (`409`), logout, HttpOnly cookie sessions, expiry, and `require_admin` guard
- [ ] Self-service password reset flow (intentionally absent for local-only privacy; recovery uses database backups)

### 4. Account & Privacy (`routes/account.py`)
- [x] Profile read/update (name, language, `save_chats`, `save_reports`, `read_aloud`, interests, reminder time, voice preferences)
- [x] Password change, full JSON data export (excluding `pw_hash`), content wipe (`DELETE /api/account/data`), and account deletion

### 5. AI Layer (`ai/ollama.py`, `ai/prompts.py`, `ai/lang.py`, `ai/nlp.py`, `ai/risk.py`)
- [x] Script-based language detection & preference resolution (`ai/lang.py`)
- [x] Local word-list NLP: emotions, negation, sentiment, intent, and unsupported-script honesty (`ai/nlp.py`)
- [x] Multilingual crisis keyword detection (`ai/risk.py`)
- [~] Ollama client, prompts, and risk classifier (`ai/ollama.py`, `ai/prompts.py`, `ai/risk.py`) — tested only with `tests/fake_ollama.py`; real `gemma3:4b` inference not yet tested
- [!] Ollama unreachable (`ollama_down`) handling under Windows TCP timing (`test_ai_down_gives_clear_error` failed: returned `timeout` at 2s before Windows 3.1s `ConnectError`)

### 6. AI Companion (`routes/companion.py`)
- [x] Thread CRUD, 7 focus modes, SQL-safe search, rename, clear, delete, and user isolation
- [x] SSE streaming replies, crisis banner, temporary unsaved chats (`save_chats=False`), regenerate, failed-turn rollback, pagination, memory summary, and chat emotion patterns (tested with `fake_ollama`)

### 7. Adaptive Assessment, Scales & Reports (`assess/`, `routes/assess.py`, `engine/scales.py`, `engine/kb.py`, `engine/safety.py`, `kb/`)
- [x] Entry-point validation, adaptive question loop, structural question checks, skip/finish rules, and risk banners (tested with `fake_ollama`)
- [x] Screening suggestions, verbatim scales (`phq9`, `gad7`, `pss10`, `isi`), arithmetic scoring, and PHQ-9 item 9 crisis floor
- [x] Report generation, quote-evidence verification, coping source verification, consistency notes, `save_reports=False` non-storage, HTML/JSON export, and report comparison (tested with `fake_ollama`)
- [~] End-to-end assessment & report quality verification against live `gemma3:4b`

### 8. Wellbeing: Mood, Journal, Dashboard & Analytics (`routes/wellbeing.py`)
- [x] Mood check-in CRUD, intensity/tags/notes, future/invalid date rejection, 7-day trend & insights
- [x] Journal CRUD, search, tag/date filters, private-entry preview masking & user isolation
- [x] On-demand Journal AI analysis with quote verification & minimum-entries guard (tested with `fake_ollama`)
- [x] Dashboard summary & 8-week Progress Analytics aggregation

### 9. Self-Care Library & Recommendations (`engine/selfcare.py`, `routes/selfcare.py`, `kb/selfcare.json`)
- [x] 23-practice self-care library, history-matched recommendations with reasons, completion logging & deletion

### 10. Admin & Diagnostics (`routes/admin.py`)
- [x] Admin-only diagnostics, `pragma quick_check`, manual backup creation/listing, installed-model validation & runtime switching
- [~] Startup `auto_backup` rotation (`BACKUP_KEEP=10`) & `DELETE /api/admin/errors` — implemented, no dedicated unit tests

### 11. Voice & Speech (`routes/voice.py`, `web/js/voice.js`, `requirements-voice.txt`)
- [x] `/api/voice/status` & `/api/voice/stt` contract (`faster-whisper 1.2.1` installed; `voice.available() == True`; mocked STT unit test passes)
- [~] Real `faster-whisper` audio transcription & browser Web Speech / `MediaRecorder` E2E — not executed with real audio/mic

### 12. Frontend SPA (`web/index.html`, `web/css/app.css`, `web/js/*.js`, `web/js/views/*.js`)
- [~] Single-page app shell, hash router, light/dark theme, and 14 views — code exists and `GET /` serves `200`, but no automated JS/browser E2E tests exist or ran

### 13. CLI Scripts (`scripts/probe_languages.py`, `scripts/restore_backup.py`)
- [~] Language probe and backup restore CLI scripts — implemented, not executed or unit-tested

---

## Module-by-Module Status

### Module 1: Core App, Config & Rate Limiting
1. **Existing functionality:** FastAPI app lifespan (`db.init`, `admin.apply_settings`, `admin.auto_backup`), CSRF `X-QM: 1` + `Origin` check, security headers, unhandled exception logging (`db.log_error`), `/api/health`, `/api/status`, `/api/safety`, `.env` file loading (`config.py`), and sliding-window per-key rate limiting (`ratelimit.py`).
2. **Missing functionality:** No automated test covering `.env` precedence over defaults or `ratelimit.check` across all 8 limit buckets (only `login` and `chat` are tested).
3. **Files modified (working tree vs `HEAD`):** `app.py`, `config.py`, `.gitignore`, `setup.bat`, `README.md`; added `ratelimit.py`, `.env.example`, `.env` (created from `.env.example`), `PROJECT_PROGRESS.md`.
4. **Tests executed:** `.venv\Scripts\python.exe -m pytest tests -v` (`test_state_changing_calls_need_header`, `test_status_and_health`, `test_cross_origin_post_is_blocked`, `test_login_is_rate_limited`, `test_chat_is_rate_limited`, `test_errors_are_logged_without_content`) + live `GET /`, `GET /api/health`, `GET /api/safety`.
5. **Test results:** 5/6 unit tests passed (`GET /` → `200`, `GET /api/health` → `200 {"ok":true,"version":"5.0.0"}`, `GET /api/safety` → `200`); `test_errors_are_logged_without_content` **FAILED**.
6. **Remaining issues:** On Windows, `httpx.AsyncClient(base_url="http://127.0.0.1:9", timeout=2)` hits a `2s` timeout before Windows finishes TCP SYN retries (`~3.1s` to raise `ConnectError`), so `app_errors.kind` records `"timeout"` instead of `"ollama_down"`.

### Module 2: Database & Migrations
1. **Existing functionality:** SQLite WAL database (`data/quadraminds.db`), `SCHEMA` + `SCHEMA_V5` (`app_settings`, `app_errors`, `selfcare_log`, indexes), `NEW_COLUMNS` additive migration, first-user `is_admin=1` backfill, online `sqlite3.Connection.backup`, `log_error` (capped at 200 rows), and `app_settings` key/value helpers.
2. **Missing functionality:** No automated test migrating an actual legacy v4 SQLite file into v5.
3. **Files modified:** `db.py`.
4. **Tests executed:** Exercised across 55 tests in `tests/test_backend.py` and `tests/test_features.py`, including `test_backup_is_a_readable_copy` and `test_first_user_is_admin_and_diagnostics_are_private`.
5. **Test results:** All database/backup tests passed.
6. **Remaining issues:** Add a v4-to-v5 migration fixture test if backward compatibility with older DB files is required.

### Module 3: Authentication & Sessions
1. **Existing functionality:** Registration with regex email validation, required privacy consent, `scrypt` password hashing (`os.urandom(16)` salt), first-user admin flag, constant-time dummy-hash login check, `qm_session` HttpOnly cookie, 14-day expiry, logout, and `require_admin`.
2. **Missing functionality:** Self-service password reset (excluded by design since no external mail/account exists).
3. **Files modified:** `auth.py`.
4. **Tests executed:** `test_register_needs_consent_and_hashes_password`, `test_duplicate_login_logout_and_protection`, `test_users_cannot_see_each_other`, `test_first_user_is_admin_and_diagnostics_are_private`, `test_session_expiry`, `test_login_is_rate_limited`.
5. **Test results:** 6/6 passed.
6. **Remaining issues:** None in tested auth paths.

### Module 4: Account & Privacy
1. **Existing functionality:** Profile read/update (`name`, `language`, `save_chats`, `save_reports`, `read_aloud`, `interests`, `reminder_time` HH:MM validation, `voice_rate`, `voice_name`), password change, full JSON export (`/api/account/export`), content wipe (`DELETE /api/account/data`), and cascading account deletion (`POST /api/account/delete`).
2. **Missing functionality:** Dedicated unit assertions for `reminder_time`, `voice_rate`, and `voice_name` validation/persistence.
3. **Files modified:** `routes/account.py`.
4. **Tests executed:** `test_account_privacy_export_delete`, `test_selfcare_library_recommendations_and_log`.
5. **Test results:** 2/2 passed.
6. **Remaining issues:** Minor validation test gaps for reminder/voice preference fields.

### Module 5: AI Layer (`ai/`)
1. **Existing functionality:** Ollama async HTTP client (`health`, `chat`, `stream`, `chat_json` with retry & JSON fence extraction), task prompts (`ai/prompts.py`), script-based language detection across 8 Indic scripts + English/romanized fallback (`ai/lang.py`), word-list emotion/sentiment/intent analyzer (`ai/nlp.py`), and multilingual crisis keyword + LLM risk classifier (`ai/risk.py`).
2. **Missing functionality:** Real-model integration testing (`gemma3:4b` is pulled locally and `/api/tags` returns `200`, but automated tests use `tests/fake_ollama.py` only).
3. **Files modified:** `ai/ollama.py`, `ai/prompts.py`; added `ai/nlp.py`.
4. **Tests executed:** `test_language_detection`, `test_keyword_risk_multi_language`, `test_nlp_reads_feelings_and_negation`, `test_nlp_is_honest_about_unsupported_scripts`, `test_ai_down_gives_clear_error`, `test_model_risk_flag_shows_banner`.
5. **Test results:** 5/6 passed; `test_ai_down_gives_clear_error` **FAILED**.
6. **Remaining issues:**
   - `test_ai_down_gives_clear_error` fails on Windows because `timeout=2` on `http://127.0.0.1:9` raises `TimeoutException` before Windows returns `ConnectError` at `~3.1s`.
   - Real `gemma3:4b` response quality, JSON reliability, and Indic language output are unverified.

### Module 6: AI Companion (`routes/companion.py`)
1. **Existing functionality:** Thread creation with 7 focus modes, title/mode patching, SQL-escaped search across titles & messages, clear, delete, user-scoped ownership, SSE streaming replies, keyword + async model risk banners, in-memory `TEMP` threads when `save_chats=False`, regenerate last reply, failed-turn cleanup, cursor pagination, older-turn memory summary, and emotion pattern counts.
2. **Missing functionality:** Automated test coverage against real Ollama streaming and `DELETE /api/companion/threads/{tid}` endpoint assertion.
3. **Files modified:** `routes/companion.py`.
4. **Tests executed:** `test_companion_streams_and_saves`, `test_companion_crisis_banner`, `test_chats_not_stored_when_saving_is_off`, `test_companion_rename_search_modes_clear`, `test_mode_changes_the_prompt`, `test_regenerate_replaces_last_reply`, `test_failed_reply_removes_the_unanswered_message`, `test_message_pages_and_memory_note`, `test_companion_patterns_count_saved_messages`, `test_search_text_cannot_inject_sql`, `test_users_cannot_see_each_other`.
5. **Test results:** 11/11 passed (with `fake_ollama`).
6. **Remaining issues:** Live model streaming and thread-delete test coverage remain unverified.

### Module 7: Adaptive Assessment, Scales, Reports & Knowledge Base
1. **Existing functionality:** 5 entry modes (`feeling`, `problem`, `self`, `category`, `own`), adaptive questioning (`MIN_QUESTIONS=5` to `MAX_QUESTIONS=12`) with structural validation (length, multi-question, diagnostic terms, duplicate similarity, English anchor check), skip/finish rules, screening suggestions, 4 verbatim scales (`phq9`, `gad7`, `pss10`, `isi`) with arithmetic scoring and PHQ-9 item 9 crisis floor, BM25 KB retrieval (`20` concepts, `13` sources), quote-verified report sections, coping source matching, consistency notes, non-storage mode, HTML-escaped & JSON downloads, and chronological report comparison.
2. **Missing functionality:** Automated tests against live `gemma3:4b`; unit test for `DELETE /api/assess/{aid}` and `DELETE /api/reports/{rid}`.
3. **Files modified:** `assess/flow.py`, `assess/report.py`, `routes/assess.py`; added `assess/export.py`.
4. **Tests executed:** `test_questions_follow_answers_and_stop_adaptively`, `test_skip_finish_rules`, `test_model_risk_flag_shows_banner`, `test_screening_suggestions_are_validated_and_verbatim`, `test_full_report_is_verified_and_grounded`, `test_phq9_item9_forces_crisis_and_floor`, `test_report_not_stored_when_saving_off`, `test_quote_verification_unit`, `test_assessment_entry_values_are_validated`, `test_repeated_question_is_not_accepted`, `test_repeating_model_ends_questions_when_enough_answered`, `test_structural_question_checks`, `test_report_has_all_required_parts`, `test_consistency_notes_flag_mismatch_without_changing_scores`, `test_report_download_and_escaping`, `test_compare_reports_orders_by_date`, `test_compare_scores_where_both_have_them`, `test_new_endpoints_are_user_scoped`.
5. **Test results:** 18/18 passed (with `fake_ollama`).
6. **Remaining issues:** Real-model question generation and report grounding quality have not been tested end-to-end.

### Module 8: Wellbeing (`routes/wellbeing.py`)
1. **Existing functionality:** Mood check-in CRUD (mood 1–5, intensity/energy/sleep, tags, notes, future-date blocking), mood insights (distribution, weekday & tag averages, 7-day trend), Journal CRUD with private-entry preview masking, search/tag/date filtering, on-demand quote-verified Journal AI analysis (excluding private entries), Dashboard summary (streak, 7-day mood, weekly totals), and 8-week Progress Analytics.
2. **Missing functionality:** Dedicated unit test for `DELETE /api/mood/{day}` and Journal AI error handling when Ollama is down.
3. **Files modified:** `routes/wellbeing.py`.
4. **Tests executed:** `test_mood_journal_progress`, `test_mood_intensity_future_days_and_insights`, `test_journal_search_filter_tags_privacy`, `test_journal_ai_runs_only_when_asked_and_checks_quotes`, `test_journal_ai_needs_enough_entries`, `test_dashboard_and_analytics_use_real_records`, `test_search_text_cannot_inject_sql`, `test_new_endpoints_are_user_scoped`.
5. **Test results:** 8/8 passed.
6. **Remaining issues:** Real-model Journal AI formatting/quoting quality not yet tested live.

### Module 9: Self-Care Library & Recommendations
1. **Existing functionality:** 23 curated self-care practices (`kb/selfcare.json`) across 7 categories, personalized recommendations weighted from recent moods, report bands/entries, non-private journal entries, companion emotions, and user interests (with cold-start honesty), plus activity logging & deletion (`selfcare_log`).
2. **Missing functionality:** None identified in backend API; UI interaction untested automatically.
3. **Files modified:** Added `engine/selfcare.py`, `kb/selfcare.json`, `routes/selfcare.py`.
4. **Tests executed:** `test_selfcare_library_recommendations_and_log`, `test_new_endpoints_are_user_scoped`.
5. **Test results:** 2/2 passed.
6. **Remaining issues:** None in backend tests.

### Module 10: Admin & Diagnostics
1. **Existing functionality:** Admin-only `/api/admin/diagnostics` (server status, DB `quick_check` & row counts, Ollama status/installed models, voice STT status, disk usage, backups, last 30 errors), `PUT /api/admin/model` (validates against installed Ollama models and persists model/timeout), `POST /api/admin/backup`, `DELETE /api/admin/errors`, and startup `auto_backup` (max once/day, keeps 10).
2. **Missing functionality:** Unit tests for `DELETE /api/admin/errors`, `auto_backup()` throttling, and `BACKUP_KEEP=10` pruning.
3. **Files modified:** Added `routes/admin.py`.
4. **Tests executed:** `test_first_user_is_admin_and_diagnostics_are_private`, `test_backup_is_a_readable_copy`, `test_model_selection_only_accepts_installed_models`.
5. **Test results:** 3/3 passed.
6. **Remaining issues:** Add unit test coverage for error clearing and backup rotation.

### Module 11: Voice & Speech (`routes/voice.py`, `web/js/voice.js`)
1. **Existing functionality:** `/api/voice/status`, `/api/voice/stt` (25 MB upload limit, temp file cleanup, `faster-whisper` CPU `int8` transcription, 501 fallback when uninstalled), plus browser TTS (`speechSynthesis`) and `MediaRecorder` / Web Speech fallback in `web/js/voice.js`.
2. **Missing functionality:** Actual Whisper model download & real audio transcription verification; automated browser mic/TTS testing.
3. **Files modified:** `routes/voice.py`, `web/js/voice.js`.
4. **Tests executed:** `test_voice_endpoints` (with monkeypatched `transcribe`) + live `routes.voice.available()` check (`True` after installing `faster-whisper 1.2.1`).
5. **Test results:** `test_voice_endpoints` passed; `voice.available()` returned `True`.
6. **Remaining issues:** First-time Whisper model download (~460 MB for `small`) and real transcription latency/accuracy on this machine are untested.

### Module 12: Frontend SPA (`web/`)
1. **Existing functionality:** Vanilla ES-module SPA (`web/index.html`, `web/css/app.css`, `web/js/api.js`, `app.js`, `router.js`, `ui.js`, `voice.js`) and 14 view modules (`analytics`, `assess`, `auth`, `companion`, `dashboard`, `health`, `help`, `journal`, `mood`, `report`, `reports`, `selfcare`, `settings`). Replaced legacy `home.js`, `wellbeing.js`, `history.js`.
2. **Missing functionality:** Automated frontend unit tests and browser E2E tests (e.g., Playwright).
3. **Files modified:** `web/css/app.css`, `web/js/api.js`, `web/js/app.js`, `web/js/ui.js`, `web/js/voice.js`, `web/js/views/assess.js`, `auth.js`, `companion.js`, `report.js`, `settings.js`; deleted `home.js`, `history.js`, `wellbeing.js`; added `analytics.js`, `dashboard.js`, `health.js`, `help.js`, `journal.js`, `mood.js`, `reports.js`, `selfcare.js`.
4. **Tests executed:** Live `GET http://127.0.0.1:8000/` (`200 OK`); observed earlier session requests in `task-264.log` (`register`, `mood`, `progress`, `companion`, `assess`, `reports`, `journal`, `voice/status` all returning `200`).
5. **Test results:** Static HTML/assets served cleanly (`200 OK`); no automated UI test suite exists.
6. **Remaining issues:** Browser UI interactions, responsive layouts, charts, print/PDF export, and client-side error handling lack automated verification.

### Module 13: CLI Scripts (`scripts/`)
1. **Existing functionality:** `scripts/probe_languages.py` (probes installed Ollama model across 7 languages/styles) and `scripts/restore_backup.py` (lists and restores DB backups with pre-restore safety copy).
2. **Missing functionality:** Automated tests or recorded execution runs.
3. **Files modified:** Added `scripts/restore_backup.py` (unchanged: `scripts/probe_languages.py`).
4. **Tests executed:** None.
5. **Test results:** Not run.
6. **Remaining issues:** Execute both scripts to verify behavior in the current `.venv` + Windows setup.

---

## Automated Test Run Summary (`pytest tests -v`)
- **Command:** `.venv\Scripts\python.exe -m pytest tests -v`
- **Total collected:** 55 tests (`tests/test_backend.py`: 22, `tests/test_features.py`: 33)
- **Passed:** 53
- **Failed:** 2
  1. `tests/test_backend.py::test_ai_down_gives_clear_error` — `timeout` returned instead of `ollama_down` (`"Ollama"` message missing) due to `timeout=2` on `http://127.0.0.1:9` on Windows.
  2. `tests/test_features.py::test_errors_are_logged_without_content` — `app_errors[0]["kind"] == "timeout"` instead of `"ollama_down"` for the same Windows `timeout=2` reason.
- **Note:** All AI-dependent tests ran against `tests/fake_ollama.py`, not live `gemma3:4b`.

---

## Final Report: Verified Feature Completion

Calculated directly from the **Live Feature Checklist** above:

| Status | Count |
|---|---:|
| `[x]` Implemented and tested | 25 |
| `[~]` Partially implemented | 6 |
| `[ ]` Not implemented | 2 |
| `[!]` Failed or needs fixing | 2 |
| **Total checklist items** | **35** |

$$\text{Verified Feature Completion} = \frac{25}{35} \times 100\% = 71.43\%$$

**Actual verified feature completion: 71.43% (25 of 35 checklist items verified).**
