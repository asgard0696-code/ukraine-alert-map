@echo off
chcp 65001 >nul
cd /d "%~dp0"
python test_sea_aviation_tracker.py
echo.
pause
