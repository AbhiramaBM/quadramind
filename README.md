# QuadraMinds 5.0

An integrated, privacy-first **psychology knowledge and wellness intelligence platform** built with FastAPI, SQLite, hybrid BM25 + TF-IDF knowledge retrieval, Chart.js analytics, and an animated glassmorphic web UI.

> **Scope & Safety:** QuadraMinds is an educational reflection and self-monitoring tool. It does **not** diagnose psychological disorders and is not a replacement for qualified clinical care.

## Architecture Highlights

- **No Local LLMs Required:** Completely independent of Ollama, Gemma, Llama, or downloaded model weights.
- **Curated Psychology Knowledge Base:** 40+ structured, source-verified educational entries across **20 psychology topics** (Cognitive, Behavioural, Emotional regulation, Anxiety, Depression, Stress, Self-esteem, Overthinking, Cognitive distortions, Sleep, Motivation, Social psychology, Relationships, Mindfulness, CBT, DBT, ACT, Coping strategies, Grief & adjustment, Personal development), plus admin CRUD, bulk JSON import, and source verification.
- **QuadraMinds Companion (`ai/companion_engine.py`):** Combines intent recognition, topic classification, emotion & sentiment analysis, hybrid BM25 + TF-IDF retrieval, conversation context tracking, follow-up selection, and expandable psychology reference cards. Supports an optional provider-independent hosted LLM adapter (`QM_LLM_PROVIDER`) only when configured.
- **Validated Psychological Assessments:** Verbatim PHQ-9, GAD-7, PSS-10, and ISI questionnaires with arithmetic scoring, adaptive follow-up questions, safety floors, evidence-grounded reports, HTML/JSON export, and chronological comparison.
- **Personal Wellness & Chart.js Analytics:** Mood calendar, stress/sleep/habit tracking, private journal with reflection prompts and quote-verified theme review, 23 self-care practices, and interactive Chart.js graphs.
- **Authentication & Recovery:** `scrypt` password hashing, `HttpOnly` sessions, time-limited forgot/reset password tokens, email verification, and configurable SMTP (`smtp` or local `dev_outbox`).

## Windows Setup & Running

1. **Python 3.10+** (tick "Add python.exe to PATH").
2. Run `setup.bat` (creates `.venv`, installs `requirements.txt`, optionally installs `requirements-voice.txt` for local `faster-whisper` STT, and copies `.env.example` to `.env`).
3. Run `run.bat` (or `.venv\Scripts\python.exe app.py`), then open `http://127.0.0.1:8000` in Chrome or Edge.
4. Register the first account — the first user on a fresh database becomes the local administrator (unlocking **System Health** and **Knowledge Base Admin**).

## Documentation

- [Project Audit](PROJECT_AUDIT.md)
- [Project Progress Checklist](PROJECT_PROGRESS.md)
- [Technical Architecture](docs/TECHNICAL_ARCHITECTURE.md)
- [API Documentation](docs/API_DOCUMENTATION.md)
- [Testing Report](docs/TESTING_REPORT.md)
- [Four-Member Contribution Documentation](docs/TEAM_CONTRIBUTIONS.md)

## Tests

```powershell
.venv\Scripts\python.exe -m pytest tests -v
```
