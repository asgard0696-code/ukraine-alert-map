@echo off
setlocal
cd /d "%~dp0"
python build_ua_settlements_db.py
pause
