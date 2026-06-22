Запуск однією кнопкою
======================

Використовуй start_map.bat або start_all_sources.bat.
Тепер вони запускають одразу 3 процеси:

1. SERVER_MAP — сайт карти на http://127.0.0.1:8000
2. TELEGRAM_MONITOR — monitor_map.py: БПЛА, ракети, напрямки, ППО, вибухи
3. UKRAINE_ALARM_API — ukraine_alarm_api.py: офіційні тривоги та відбої

Для перезапуску використовуй restart_site.bat — він теж запускає всі 3 процеси.

Перевірка:
- check_project.bat — перевірка файлів, синтаксису і ключів .env
- run_test_local_air_alert_api_flow.bat — локальний тест без зовнішнього API
- run_test_ukraine_alarm_api_once.bat — разова перевірка реального Ukraine Alarm API

.env:
UKRAINE_ALARM_API_TOKEN=...
UKRAINE_ALARM_POLL_SECONDS=20
UKRAINE_ALARM_TYPES=all або air_raid

API_ID=...
API_HASH=...
STRING_SESSION=...
