@echo off
chcp 65001 >nul
cd /d "%~dp0"
python test_sea_aviation_tracker.py --post
echo.
echo Події відправлено. Відкрий карту або натисни Ctrl+F5.
pause
