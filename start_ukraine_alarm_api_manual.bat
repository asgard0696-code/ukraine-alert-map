@echo off
setlocal
cd /d "%~dp0"
echo Manual Ukraine Alert API monitor.
echo Normally you do NOT need this because SERVER_MAP starts it automatically.
python ukraine_alarm_api.py
pause
