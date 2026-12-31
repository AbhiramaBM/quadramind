@echo off
cd /d "%~dp0"
where python >nul 2>nul || (echo Python 3.10 or newer is required. Get it from python.org and tick "Add to PATH". & exit /b 1)
if not exist .venv python -m venv .venv
call .venv\Scripts\activate.bat
python -m pip install --upgrade pip
pip install -r requirements.txt || exit /b 1
echo.
set /p VOICE=Install local speech-to-text (faster-whisper, downloads a model on first use)? [y/N]: 
if /i "%VOICE%"=="y" pip install -r requirements-voice.txt
if not exist .env copy .env.example .env >nul
echo.
echo Setup done. Next: install Ollama from https://ollama.com, then run:  ollama pull gemma3:4b
echo Then start the app with run.bat
