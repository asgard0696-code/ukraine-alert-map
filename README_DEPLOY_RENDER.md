# Deploy telegram_alert_map на Render

Цей пакет додає файли для розгортання проєкту на Render як Docker Web Service.

## Файли з цього patch

Скопіюй у корінь проєкту `telegram_alert_map`:

```text
Dockerfile
requirements.txt
render.yaml
start_render.py
Procfile
.dockerignore
.gitignore
.env.example
README_DEPLOY_RENDER.md
```

## Що запускається на сервері

`start_render.py` запускає:

```text
1. FastAPI сайт: uvicorn app:app
2. monitor_map.py — Telegram monitor, якщо є API_ID/API_HASH/STRING_SESSION
3. ukraine_alarm_api.py — офіційні тривоги, якщо є UKRAINE_ALARM_API_TOKEN
```

`BACKEND_URL` всередині Render автоматично ставиться на:

```text
http://127.0.0.1:$PORT/api/event
```

Тобто monitor-и шлють події в той самий контейнер, де працює карта.

## Підготовка перед GitHub

У корені проєкту має бути така структура:

```text
app.py
parser.py
monitor_map.py
ukraine_alarm_api.py
templates/index.html
static/app.js
static/safe_event_markers.js
static/icons/...
Dockerfile
requirements.txt
render.yaml
start_render.py
```

Не додавай `.env` у GitHub. Секрети треба вносити в Render Dashboard.

## Залити на GitHub

У папці проєкту:

```bat
git init
git add .
git commit -m "deploy telegram alert map"
git branch -M main
git remote add origin https://github.com/ТВІЙ_АКАУНТ/telegram-alert-map.git
git push -u origin main
```

## Render

1. Відкрий Render.
2. New → Web Service.
3. Підключи GitHub repository.
4. Render має побачити `Dockerfile`.
5. У Environment додай змінні:

```text
API_ID
API_HASH
STRING_SESSION
UKRAINE_ALARM_API_TOKEN
RESTART_WORKERS=1
TZ=Europe/Kyiv
```

Якщо хочеш тимчасово запустити тільки карту без Telegram:

```text
DISABLE_TELEGRAM_MONITOR=1
```

Якщо хочеш тимчасово без Ukraine Alarm API:

```text
DISABLE_UKRAINE_ALARM_API=1
```

## Локальна перевірка перед deploy

У корені проєкту:

```bat
pip install -r requirements.txt
python start_render.py
```

Потім відкрий:

```text
http://127.0.0.1:8000
```

## Важливо

Безкоштовний сервер може засинати або мати ліміти. Для постійного бойового моніторингу краще VPS, але для перевірки й демонстрації Render підходить.
