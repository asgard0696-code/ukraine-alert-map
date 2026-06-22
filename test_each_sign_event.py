from __future__ import annotations

import json
import time
from datetime import datetime, timezone
from urllib import request

BACKEND_URL = "http://127.0.0.1:8000/api/event"


def post(payload: dict) -> None:
    payload["timestamp"] = datetime.now(timezone.utc).isoformat()
    payload.setdefault("source", "LOCAL EACH SIGN TEST")
    payload.setdefault("username", "each_sign_test")
    payload.setdefault("link", None)
    payload.setdefault("level", "warning")
    payload.setdefault("action", "set")
    payload.setdefault("state_kind", "threat")

    data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    req = request.Request(
        BACKEND_URL,
        data=data,
        headers={"Content-Type": "application/json"},
        method="POST",
    )

    with request.urlopen(req, timeout=7) as resp:
        body = resp.read().decode("utf-8", errors="replace")

    print("POST OK:", payload["category"], "→", ", ".join(payload["regions"]), body[:100])


# Тестові повідомлення, схожі на реальні, для кожного знаку з панелі.
# Рознесені по різних областях/містах, щоб знаки не накладалися один на одного.
EVENTS = [
    {
        "category": "БПЛА / Shahed",
        "regions": ["Сумська область"],
        "locations": [
            {"name": "Велика Писарівка", "region": "Сумська область", "lat": 50.4246, "lon": 35.4793}
        ],
        "direction": None,
        "keywords": ["бпл", "бпла", "шахед", "дрон"],
        "text": "Сумщина:\nБпЛА на Велику Писарівку",
    },
    {
        "category": "Крилаті ракети",
        "regions": ["Полтавська область"],
        "locations": [
            {"name": "Полтава", "region": "Полтавська область", "lat": 49.5883, "lon": 34.5514}
        ],
        "direction": None,
        "keywords": ["крилата ракета", "кр", "калібр", "х-101"],
        "text": "Полтавщина:\nКрилата ракета курсом на Полтаву",
    },
    {
        "category": "Балістика",
        "regions": ["Харківська область"],
        "locations": [
            {"name": "Харків", "region": "Харківська область", "lat": 49.9935, "lon": 36.2304}
        ],
        "direction": None,
        "keywords": ["балістика", "іскандер", "кинджал"],
        "text": "Харківщина:\nЗагроза застосування балістики на Харків",
    },
    {
        "category": "Загроза (Орешник)",
        "regions": ["Київ"],
        "locations": [
            {"name": "Київ", "region": "Київ", "lat": 50.4501, "lon": 30.5234}
        ],
        "direction": None,
        "keywords": ["орешник", "балістична загроза"],
        "text": "м. Київ:\nЗагроза застосування Орешник",
    },
    {
        "category": "КАБ / авіабомби",
        "regions": ["Запорізька область"],
        "locations": [
            {"name": "Запоріжжя", "region": "Запорізька область", "lat": 47.8388, "lon": 35.1396}
        ],
        "direction": None,
        "keywords": ["каб", "авіабомба", "фаб", "умпк"],
        "text": "Запорізька область:\nКАБ / авіабомба у напрямку Запоріжжя",
    },
    {
        "category": "Авіація / носії",
        "regions": ["Чернігівська область"],
        "locations": [
            {"name": "Чернігів", "region": "Чернігівська область", "lat": 51.4982, "lon": 31.2893}
        ],
        "direction": None,
        "keywords": ["авіація", "носії", "ту-95", "міг-31к"],
        "text": "Чернігівщина:\nАктивність авіації / носіїв у повітрі",
    },
    {
        "category": "Пуски / загроза",
        "regions": ["Миколаївська область"],
        "locations": [
            {"name": "Миколаїв", "region": "Миколаївська область", "lat": 46.9750, "lon": 31.9946}
        ],
        "direction": None,
        "keywords": ["пуск", "імітація", "загроза пусків"],
        "text": "Миколаївщина:\nІмітація пусків / загроза пусків",
    },
    {
        "category": "ППО",
        "regions": ["Черкаська область"],
        "locations": [
            {"name": "Черкаси", "region": "Черкаська область", "lat": 49.4444, "lon": 32.0598}
        ],
        "direction": None,
        "keywords": ["ппо", "робота ппо", "збиття"],
        "text": "Черкащина:\nПрацює ППО, є збиття",
    },
    {
        "category": "Вибухи",
        "regions": ["Дніпропетровська область"],
        "locations": [
            {"name": "Дніпро", "region": "Дніпропетровська область", "lat": 48.4647, "lon": 35.0462}
        ],
        "direction": None,
        "keywords": ["вибухи", "детонація", "гучно"],
        "text": "Дніпропетровщина:\nДніпро - вибухи",
    },
]


if __name__ == "__main__":
    print("Відправляю тест для кожного знаку з панелі...")
    print()
    print("Очікувано на карті:")
    print("1. БПЛ — Велика Писарівка / Сумщина")
    print("2. Крилата ракета — Полтава")
    print("3. Балістика — Харків")
    print("4. Орешник — Київ")
    print("5. КАБ — Запоріжжя")
    print("6. Авіація — Чернігів")
    print("7. Пуск/імітація — Миколаїв")
    print("8. ППО — Черкаси")
    print("9. Вибухи — Дніпро")
    print()

    for event in EVENTS:
        post(event)
        time.sleep(0.45)

    print()
    print("Зачекай 2-3 секунди або натисни Ctrl+F5.")
    print("Якщо стоїть safe_event_markers.js, перші 6 нових білих знаків мають показатися на карті без підписів.")
    print("Пуск/ППО/Вибухи перевіряють старі службові знаки.")
    input("Готово. Натисни Enter...")
