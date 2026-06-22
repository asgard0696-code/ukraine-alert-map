@echo off
chcp 65001 >nul
cd /d "%~dp0"

echo =========================================================
echo TEST: MiG-31K / Kinzhal / missile direction updates
echo =========================================================
echo.

python test_mig31_missile_direction_updates.py --post

echo.
pause
