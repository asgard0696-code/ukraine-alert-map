@echo off
chcp 65001 >nul
cd /d "%~dp0"

echo ============================================
echo TEST: MiG-31K takeoff / no missile spam
echo ============================================
echo.

python test_mig31_takeoff_eta.py

echo.
pause
