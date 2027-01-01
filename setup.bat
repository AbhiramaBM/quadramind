@echo off
cd /d "%~dp0"
where python >nul 2>nul || (echo Python 3.10 or newer is required. Get it from python.org and tick "Add to PATH". & exit /b 1)
if not exist .venv python -m venv .venv
call .venv\Scripts\activate.bat
python -m pip install --upgrade pip
pip install -r requirements.txt || exit /b 1
echo.
set /p VOICE=Install optional local speech-to-text (faster-whisper)? [y/N]: 
if /i "%VOICE%"=="y" pip install -r requirements-voice.txt
if not exist .env copy .env.example .env >nul
echo.
echo Setup done. Start QuadraMinds with run.bat and open http://127.0.0.1:8000
