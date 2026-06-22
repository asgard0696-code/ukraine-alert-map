# Два джерела даних для карти

## Джерело 1 — Ukraine Alert API
Файл `ukraine_alarm_api.py` бере тільки офіційні тривоги та відбої:
- `/api/v3/alerts/status` — перевірка, чи змінилися дані;
- `/api/v3/alerts` — активні області / регіони / громади з тривогами.

Це джерело фарбує карту червоним і знімає тривогу після відбою.

## Джерело 2 — Telegram monitor
Файл `monitor_map.py` залишається для повідомлень про:
- БПЛА / Shahed;
- крилаті ракети;
- балістику;
- КАБ;
- напрямки руху;
- ППО;
- вибухи.

## .env
Додай:

```env
UKRAINE_ALARM_API_TOKEN=твій_ключ_з_ukrainealarm
UKRAINE_ALARM_POLL_SECONDS=20
UKRAINE_ALARM_TYPES=air_raid
```

## Запуск
Найпростіше:

```bat
start_all_sources.bat
```

Або окремо:

```bat
python -m uvicorn app:app --reload
python monitor_map.py
python ukraine_alarm_api.py
```
