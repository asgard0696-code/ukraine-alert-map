@echo off
setlocal
cd /d "%~dp0"
python check_ukraine_alarm_alerts_only.py
pause
