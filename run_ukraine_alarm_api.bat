@echo off
chcp 65001 >nul
setlocal

title UKRAINE_ALARM_API
cd /d "%~dp0"

echo Starting Ukraine Alert API monitor...
echo This source updates ONLY official air-alert states / clears.
echo.
python ukraine_alarm_api.py

echo.
pause
