@echo off
chcp 65001 >nul
title Очистити тестові події карти

cd /d "%~dp0"

echo ==========================================
echo Очищення тестових подій карти
echo ==========================================
echo.

echo 1) Закрий SERVER_MAP та TELEGRAM_MONITOR або натисни CTRL+C у цих вікнах.
echo 2) Після цього натисни будь-яку клавішу тут.
pause >nul

if exist "map_events.jsonl" (
    del "map_events.jsonl"
    echo Видалено map_events.jsonl
) else (
    echo map_events.jsonl не знайдено. Це нормально.
)

echo.
echo Тепер можна знову запускати start_map.bat
echo.
pause
