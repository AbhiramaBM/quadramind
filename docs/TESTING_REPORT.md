# QuadraMinds 5.0 — Testing Report

**Date:** 2027-01-01  
**Verified Automated Command:** `.venv\Scripts\python.exe -m pytest tests -v --tb=short`  
**Automated Result:** **59 passed, 0 failed, 0 skipped** (`56.40s` runtime)

---

## 1. Test Environment & Isolation

- Every test executes against an isolated temporary `DATA_DIR` (`pytest` `tmp_path` fixture in `tests/conftest.py`).
- External paid AI APIs and local LLM inference are completely removed (`mode == "knowledge_engine"`, `external_ai == False`, `local_llm == False`).
- Email recovery tests use `MAIL_MODE="dev_outbox"` and explicitly assert HTTP `503` failure handling when `MAIL_MODE="smtp"` is unconfigured.

---

## 2. Suite Summary

| Suite File | Tests | Result | Areas Verified |
|---|---:|---|---|
| `tests/test_backend.py` | 26 | **26 passed** | Consent registration & `scrypt` hashing, login/logout, CSRF `X-QM: 1` protection, user data isolation, forgot/reset password & email verification, SMTP failure honesty, multi-language detection & crisis keywords, companion overthinking retrieval & attribution, adaptive companion responses, companion feedback (`👍/👎`), conversation history search, user profile stats, native-script Hindi response, adaptive assessment questioning & finish/skip rules, verbatim `PHQ-9`/`GAD-7`/`PSS-10`/`ISI` scoring & PHQ-9 Item 9 crisis floor, quote verification, mood/journal/progress, privacy export/delete, voice status/mock STT, `/api/health` & `/api/status` |
| `tests/test_features.py` | 29 | **29 passed** | All 20 KB topics, admin CRUD/import/source verification, NLP emotion & negation analysis, unsupported script honesty, prompt-injection sanitization, first-user admin & private diagnostics, online SQLite backups, cross-origin rejection, session expiry, login & chat rate limiting, SQL-injection resilience in search, user scoping on all endpoints, thread rename/search/modes/clear/regenerate, non-repetitive pure KB diversity & `emotion_state`, pagination & patterns, mood insights & future-day validation, private journal filters & quote-verified theme review, 23 self-care recommendations & logging, non-demo SQLite analytics/dashboard aggregation, structural interview checks, report consistency flags & escaped HTML downloads, chronological report comparison |
| `tests/test_frontend.py` | 4 | **4 passed** | Live `/` and `Cache-Control` assets, `gsap.min.js` & `chart.umd.min.js` serving, every ES module import resolution across `web/js/`, all redesigned routes (`/companion`, `/conversations`, `/analytics`, `/profile`, `/knowledge`, etc.), dark/light theme, `@media (max-width: 820px)`, `prefers-reduced-motion`, zero `ollama`/`gemma` remnants |

---

## 3. Live Server HTTP Verification

Checked against live FastAPI daemon running on `http://127.0.0.1:8000`:
- `GET /` → `200 OK`, `Cache-Control: no-store, must-revalidate`, serving `app.js?v=5.1.0` & `app.css?v=5.1.0`.
- `GET /api/health` → `200 OK`, `{"ok": true, "version": "5.0.0", "mode": "knowledge_engine"}`.
- All **29** cache-busted CSS, GSAP, Chart.js, and ES module `.js?v=5.1.0` asset paths served `200 OK` with **0 import/export symbol mismatches**.

---

## 4. Known Unexecuted E2E Environments

- **Interactive Chrome DevTools E2E (`browser` subagent):** The `chrome_devtools` MCP server was unavailable in the agent environment, so live click-through verification across authenticated DOM routes via Chrome DevTools MCP remains unverified automatically and should be exercised in the local Chrome/Edge browser against `http://127.0.0.1:8000`.
- **Live External SMTP Relay & Live Microphone PCM Audio:** Unconfigured SMTP properly fails with `503` by test; real external SMTP delivery and physical microphone capture await live environment credentials/hardware.
