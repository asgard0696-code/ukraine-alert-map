@echo off
chcp 65001 >nul
cd /d "%~dp0"

echo =========================================================
echo TEST ONLY PARSER: no post to map
echo =========================================================
echo.

python test_mig31_missile_direction_updates.py --no-post

echo.
pause
