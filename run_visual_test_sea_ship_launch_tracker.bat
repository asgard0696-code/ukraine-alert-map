@echo off
setlocal
cd /d "%~dp0"

where py >nul 2>nul
if %errorlevel%==0 (
  py test_sea_ship_launch_tracker.py --post
) else (
  python test_sea_ship_launch_tracker.py --post
)

pause
