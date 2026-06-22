@echo off
chcp 65001 >nul
cd /d "%~dp0"

echo =====================================================
echo TEST: Вся Україна - ракетна небезпека / зліт МіГ-31К
echo =====================================================
echo.

python test_mig31_launch_boundary.py

echo.
pause
