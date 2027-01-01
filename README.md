# QuadraMinds 5.0

An integrated, privacy-first **psychology knowledge and wellness intelligence platform** built with FastAPI, SQLite, hybrid BM25 + TF-IDF knowledge retrieval, Chart.js analytics, GSAP motion choreography, and a spatial neural glassmorphism web UI.

> **Scope & Safety:** QuadraMinds is an educational reflection and self-monitoring tool. It does **not** diagnose psychological disorders and is not a replacement for qualified clinical care.

## Architecture Highlights

- **100% Pure Knowledge Engine (`knowledge_engine`):** Completely independent of external AI APIs (OpenAI, Gemini, Claude) and completely independent of local generative LLMs (Ollama, Gemma, Llama).
- **Curated Psychology Knowledge Base:** 40+ structured, source-verified educational entries across **20 psychology topics** (Cognitive, Behavioural, Emotional regulation, Anxiety, Depression, Stress, Self-esteem, Overthinking, Cognitive distortions, Sleep, Motivation, Social psychology, Relationships, Mindfulness, CBT, DBT, ACT, Coping strategies, Grief & adjustment, Personal development), plus admin CRUD, bulk JSON import, and source verification.
- **QuadraMinds Companion (`ai/companion_engine.py`):** Combines intent recognition, topic classification, emotion & sentiment analysis, pure local hybrid BM25 + TF-IDF retrieval, conversation context tracking, non-repetitive empathetic response synthesis, reflection exercises, follow-up selection, feedback capture (`👍/👎`), native-script multilingual replies (`en`, `hi`, `kn`, `ta`, `te`, `ml`), and expandable psychology reference cards.
- **Futuristic Bento & Motion UI:** Neural-network particle canvas, mouse-following aura, floating spatial navigation rail + top HUD, GSAP entrance/counter animations, `prefers-reduced-motion` support, dark/light theme persistence, animated Companion Orb (`calm`, `empathetic`, `grounding`, `encouraging`, `crisis`), and dedicated Conversation History (`/conversations`) & Profile (`/profile`) studios.
- **Validated Psychological Assessments:** Verbatim PHQ-9, GAD-7, PSS-10, and ISI questionnaires with arithmetic scoring, adaptive follow-up questions, safety floors, evidence-grounded reports, HTML/JSON export, and chronological comparison.
- **Analytic Dashboard & Personal Wellness (`/analytics`):** Interactive Chart.js graphs for daily/weekly/monthly mood, stress & sleep telemetry, emotion/topic distributions, assessment severity trends, 8-week consistency heatmap, habit adherence, private searchable journal, and 23 self-care practices—backed strictly by SQLite records with JSON/CSV export (`demo: false`).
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
