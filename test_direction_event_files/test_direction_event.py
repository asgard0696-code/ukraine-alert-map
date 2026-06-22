from __future__ import annotations

import json
import time
from urllib import request, error
from datetime import datetime, timezone

BACKEND_URL = "http://127.0.0.1:8000/api/event"


def post_event(payload: dict) -> None:
    data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    req = request.Request(
        BACKEND_URL,
        data=data,
        headers={"Content-Type": "application/json"},
        method="POST",
    )

    try:
        with request.urlopen(req, timeout=5) as resp:
            resp.read()
        print(f"OK: {payload['category']} | {', '.join(payload['regions'])}")
    except error.URLError as exc:
        print(f"ПОМИЛКА: не вдалося передати подію на карту: {exc}")
        print("Перевір, що сервер карти запущений: start_map.bat або restart_site.bat")


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


events = [
    {
        "timestamp": now_iso(),
        "source": "Тест",
        "username": "test",
        "link": None,
        "regions": ["Полтавська область", "Черкаська область"],
        "direction": {
            "from_region": "Полтавська область",
            "to_region": "Черкаська область",
            "label": "Полтавська область → Черкаська область",
        },
        "category": "Крилаті ракети",
        "keywords": ["крилаті ракети", "напрямок"],
        "level": "danger",
        "action": "event_only",
        "state_kind": "event",
        "text": "ТЕСТ: 12 крилатих ракет з Полтавщини на Черкащину, Золотоніський район.",
    },
    {
        "timestamp": now_iso(),
        "source": "Тест",
        "username": "test",
        "link": None,
        "regions": ["Сумська область", "Київська область"],
        "direction": {
            "from_region": "Сумська область",
            "to_region": "Київська область",
            "label": "Сумська область → Київська область",
        },
        "category": "БПЛА / Shahed",
        "keywords": ["бпла", "шахед", "напрямок"],
        "level": "warning",
        "action": "event_only",
        "state_kind": "event",
        "text": "ТЕСТ: БПЛА з Сумщини у напрямку Київщини.",
    },
    {
        "timestamp": now_iso(),
        "source": "Тест",
        "username": "test",
        "link": None,
        "regions": ["Черкаська область"],
        "direction": {
            "to_region": "Черкаська область",
            "course": "західний",
            "label": "курс: західний",
        },
        "category": "БПЛА / Shahed",
        "keywords": ["бпла", "західний курс"],
        "level": "warning",
        "action": "event_only",
        "state_kind": "event",
        "text": "ТЕСТ: 6 БПЛА на Черкащині західним курсом.",
    },
]


if __name__ == "__main__":
    print("Надсилаю тестові події на карту...")
    print("Сервер має бути запущений на http://127.0.0.1:8000")
    print("-" * 70)

    for payload in events:
        payload["timestamp"] = now_iso()
        post_event(payload)
        time.sleep(0.8)

    print("-" * 70)
    print("Готово. Відкрий карту і натисни Ctrl + Shift + R, якщо події не з'явились.")
    print("Очікувано:")
    print("1) Значок КР біля Полтавської/Черкаської області.")
    print("2) Значок БПЛА біля Сумської/Київської області.")
    print("3) У журналі має бути рядок 'Напрямок: область → область' або 'Курс: західний'.")
    input("Натисни Enter для закриття...")
