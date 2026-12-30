@echo off
cd /d "%~dp0"
call .venv\Scripts\activate.bat
echo Open http://127.0.0.1:8000 in Chrome or Edge.
python app.py
