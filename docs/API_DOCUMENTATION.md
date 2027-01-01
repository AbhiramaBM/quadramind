# QuadraMinds 5.0 — API Documentation

All state-changing requests (`POST`, `PUT`, `PATCH`, `DELETE`) require header `X-QM: 1` and matching `Origin` / `Host` (CSRF protection). Authenticated endpoints use the `HttpOnly` cookie `qm_session`.

## 1. Health & Safety
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/health` | Public | Returns `{ok, version, mode}` (`retrieval_only` or `hosted_adapter`). |
| `GET` | `/api/status` | User | Returns Knowledge Base stats, LLM adapter mode, mail mode, and voice STT status. |
| `GET` | `/api/safety` | Public | Returns verified emergency, India, and international helpline details. |

## 2. Authentication & Password Recovery (`/api/auth`)
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `POST` | `/api/auth/register` | Public | Registers user (`email`, `password`, `name`, `consent`, `save_chats`, `save_reports`). First user becomes admin. |
| `POST` | `/api/auth/login` | Public | Verifies `scrypt` password, rate-limited (`8 / 10 min`), sets `qm_session`. |
| `POST` | `/api/auth/logout` | Public | Revokes current session token and clears cookie. |
| `GET` | `/api/auth/me` | User | Returns current public profile including `is_admin` and `email_verified`. |
| `POST` | `/api/auth/forgot-password` | Public | Issues time-limited SHA-256 hashed reset token and sends via SMTP or `dev_outbox`. |
| `POST` | `/api/auth/reset-password` | Public | Validates single-use token, updates `pw_hash`, invalidates active sessions. |
| `POST` | `/api/auth/send-verification` | User | Sends email verification token via configured mail mode. |
| `POST` | `/api/auth/verify-email` | Public | Marks `email_verified=1` for a valid verification token. |
| `GET` | `/api/auth/dev-mailbox` | Public (`dev_outbox` only) | Returns local development mailbox (`404` when `QM_MAIL_MODE != dev_outbox`). |

## 3. Psychology Knowledge Base (`/api/knowledge`)
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/knowledge/topics` | User | Lists all 20 psychology topics with total & verified entry counts. |
| `GET` | `/api/knowledge` | User | Hybrid BM25 + TF-IDF search (`q`, `topic`, `approach`, `verified_only`, `limit`). |
| `GET` | `/api/knowledge/{knowledge_id}` | User | Returns full entry plus resolved `related_details`. |
| `GET` | `/api/knowledge/sources` | Admin | Lists tracked source registry records. |
| `POST` | `/api/knowledge` | Admin | Creates a new knowledge entry and runs source verification. |
| `PUT` | `/api/knowledge/{knowledge_id}` | Admin | Updates an entry and re-verifies source attribution. |
| `DELETE` | `/api/knowledge/{knowledge_id}` | Admin | Deletes an entry. |
| `POST` | `/api/knowledge/{knowledge_id}/verify` | Admin | Sets `verified` or `rejected` with verification note. |
| `POST` | `/api/knowledge/import` | Admin | Bulk JSON import of entries with per-entry status report. |

## 4. QuadraMinds Companion (`/api/companion`)
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/companion/threads` | User | Lists saved & temporary threads; supports `q` search. |
| `POST` | `/api/companion/threads` | User | Creates thread in chosen focus `mode` (`general`, `stress`, `anxiety`, `relationship`, `motivation`, `academic`, `reflection`). |
| `PATCH` | `/api/companion/threads/{tid}` | User | Renames thread or switches `mode`. |
| `GET` | `/api/companion/threads/{tid}/messages` | User | Paginated messages with timestamps, `topic`, `references`, `followups`, `source_mode`. |
| `POST` | `/api/companion/threads/{tid}/messages` | User | Streams SSE tokens, optional `risk` banner, and `done` metadata (`references`, `followups`, `related_topics`). |
| `POST` | `/api/companion/threads/{tid}/regenerate` | User | Regenerates the latest assistant reply. |
| `POST` | `/api/companion/threads/{tid}/clear` | User | Clears messages while keeping the thread. |
| `DELETE` | `/api/companion/threads/{tid}` | User | Deletes the thread. |
| `GET` | `/api/companion/patterns` | User | Returns word-list emotion counts & average sentiment for saved messages. |

## 5. Psychological Assessment & Reports (`/api/assess`, `/api/reports`)
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/assess/options` | User | Lists `feeling`, `problem`, `category`, and `self` entry choices. |
| `GET` | `/api/assess` | User | Lists user's in-progress assessments. |
| `POST` | `/api/assess` | User | Starts adaptive assessment and returns first question. |
| `POST` | `/api/assess/{aid}/answer` | User | Submits answer or skip; tracks 6 dimensions and safety risk. |
| `POST` | `/api/assess/{aid}/finish` | User | Transitions to `screening` once >= 2 questions are answered. |
| `GET` | `/api/assess/{aid}/screening` | User | Suggests relevant scales (`phq9`, `gad7`, `pss10`, `isi`). |
| `GET` | `/api/assess/{aid}/scale/{sid}` | User | Returns verbatim scale items and response options. |
| `POST` | `/api/assess/{aid}/scale/{sid}` | User | Scores scale arithmetically; enforces PHQ-9 item 9 crisis floor. |
| `POST` | `/api/assess/{aid}/skip-scales` | User | Marks questionnaires skipped. |
| `POST` | `/api/assess/{aid}/report` | User | Generates quote-verified report (persisted if `save_reports=True`). |
| `GET` | `/api/reports` | User | Lists saved reports. |
| `GET` | `/api/reports/{rid}` | User | Fetches one report. |
| `GET` | `/api/reports/{rid}/download` | User | Exports escaped `html` or `json` attachment. |
| `GET` | `/api/reports/compare?a=&b=` | User | Chronologically compares two reports and shared scale scores. |

## 6. Wellbeing, Analytics, Self-Care, Account, Admin & Voice
- **Mood (`/api/mood`):** `GET /api/mood`, `PUT /api/mood` (mood, intensity, energy, sleep, stress, sleep_hours, habits, tags, note), `DELETE /api/mood/{day}`, `GET /api/mood/insights`.
- **Journal (`/api/journal`):** `GET /api/journal/prompts`, `GET /api/journal`, `GET /api/journal/{jid}`, `POST /api/journal`, `PUT /api/journal/{jid}`, `DELETE /api/journal/{jid}`, `POST /api/journal/analyze`.
- **Dashboard & Analytics:** `GET /api/dashboard`, `GET /api/progress`, `GET /api/analytics`, `GET /api/analytics/export`.
- **Self-Care:** `GET /api/selfcare/library`, `GET /api/selfcare/recommend`, `POST /api/selfcare/log`, `GET /api/selfcare/history`, `DELETE /api/selfcare/log/{lid}`.
- **Account:** `GET /api/account`, `PUT /api/account`, `POST /api/account/password`, `GET /api/account/export`, `DELETE /api/account/data`, `POST /api/account/delete`.
- **Admin:** `GET /api/admin/diagnostics`, `POST /api/admin/backup`, `DELETE /api/admin/errors`.
- **Voice:** `GET /api/voice/status`, `POST /api/voice/stt`.
