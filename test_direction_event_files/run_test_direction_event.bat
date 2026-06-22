@echo off
chcp 65001 >nul
title TEST_DIRECTION_EVENTS

cd /d "%~dp0"

echo ==========================================
echo TEST DIRECTION EVENTS
echo ==========================================
echo.
echo Перевір, що сайт карти вже запущений:
echo http://127.0.0.1:8000
echo.
echo Надсилаю тестові події...
echo.

python test_direction_event.py

echo.
pause
