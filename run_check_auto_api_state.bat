@echo off
setlocal
cd /d "%~dp0"
python check_auto_api_state.py
pause
