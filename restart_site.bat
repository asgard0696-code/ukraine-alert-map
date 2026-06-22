@echo off
setlocal

title RESTART_ALL_SOURCES
set "PROJECT_DIR=%~dp0"
cd /d "%PROJECT_DIR%"

echo ==========================================
echo RESTART MAP + TELEGRAM + AUTO UKRAINE ALERT API
echo ==========================================
echo Project folder:
echo %PROJECT_DIR%
echo.

echo Stopping old windows...
taskkill /FI "WINDOWTITLE eq SERVER_MAP*" /T /F >nul 2>&1
taskkill /FI "WINDOWTITLE eq TELEGRAM_MONITOR*" /T /F >nul 2>&1
taskkill /FI "WINDOWTITLE eq UKRAINE_ALARM_API*" /T /F >nul 2>&1

echo Checking port 8000...
for /f "tokens=5" %%a in ('netstat -ano ^| findstr ":8000" ^| findstr "LISTENING"') do (
    echo Closing process on port 8000, PID %%a
    taskkill /PID %%a /F >nul 2>&1
)

echo Waiting 2 seconds...
timeout /t 2 /nobreak >nul

if not exist "%PROJECT_DIR%app.py" (
    echo ERROR: app.py not found.
    pause
    exit /b 1
)
if not exist "%PROJECT_DIR%monitor_map.py" (
    echo ERROR: monitor_map.py not found.
    pause
    exit /b 1
)
if not exist "%PROJECT_DIR%ukraine_alarm_api.py" (
    echo ERROR: ukraine_alarm_api.py not found.
    pause
    exit /b 1
)

echo Starting SERVER_MAP + AUTO Ukraine Alert API...
start "SERVER_MAP" cmd /k "cd /d ""%PROJECT_DIR%"" && set AUTO_START_UKRAINE_ALARM_API=1 && python -m uvicorn app:app --reload"

echo Waiting 7 seconds...
timeout /t 7 /nobreak >nul

echo Starting TELEGRAM_MONITOR...
start "TELEGRAM_MONITOR" cmd /k "cd /d ""%PROJECT_DIR%"" && python monitor_map.py"

echo Opening browser...
start "" "http://127.0.0.1:8000"

echo.
echo ==========================================
echo RESTART COMPLETE.
echo SERVER_MAP       = map site + Ukraine Alert API background
echo TELEGRAM_MONITOR = Telegram source
echo.
echo If browser was already open, press Ctrl+F5.
echo ==========================================
echo.
pause
