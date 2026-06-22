from __future__ import annotations

import json
import time
from datetime import datetime, timezone
from urllib import error, request

from parser import parse_messages_for_map

BACKEND_URL = "http://127.0.0.1:8000/api/event"

MESSAGES = [
    "Миколаївщина:\n8 БпЛА на Березнегувате з Херсонщини",
    (
        "Миколаївщина:\n"
        "8 БпЛА розділились: "
        "одна група 3 БпЛА на північ, "
        "друга група 2 БпЛА на Шепетівку, "
        "інша група 2 БпЛА в районі Славутича, "
        "окрема група 1 БпЛА на Полтаву"
    ),
]


def fail(message: str) -> None:
    raise AssertionError(message)


def event_count(item: dict) -> int:
    direction = item.get("direction") or {}
    if direction.get("count"):
        return int(direction["count"])

    text = str(item.get("text") or "")
    for value in ("8", "3", "2", "1"):
        if value in text:
            return int(value)
    return 1


def target_name(item: dict) -> str:
    direction = item.get("direction") or {}
    to_location = direction.get("to_location") or {}
    if to_location.get("name"):
        return str(to_location["name"])
    if direction.get("course"):
        return str(direction["course"])
    return "без напрямку"


def run_parser_checks() -> list[dict]:
    parsed: list[dict] = []

    first_items = parse_messages_for_map(MESSAGES[0], source="LOCAL 8 TARGET TEST")
    if len(first_items) != 1:
        fail(f"Перше повідомлення мало дати 1 подію, отримано {len(first_items)}")

    first = first_items[0]
    first_direction = first.get("direction") or fail("У першій події немає direction")
    if first_direction.get("from_region") != "Херсонська область":
        fail(f"Очікував старт з Херсонської області, отримано {first_direction.get('from_region')}")
    if (first_direction.get("to_location") or {}).get("name") != "Березнегувате":
        fail("Перша ціль має бути Березнегувате")
    parsed.append(first)

    split_items = parse_messages_for_map(MESSAGES[1], source="LOCAL 8 TARGET TEST")
    if len(split_items) != 4:
        fail(f"Повідомлення про розділення мало дати 4 гілки, отримано {len(split_items)}")

    expected = {
        "північний": 3,
        "Шепетівка": 2,
        "Славутич": 2,
        "Полтава": 1,
    }
    actual: dict[str, int] = {}
    for item in split_items:
        direction = item.get("direction") or fail(f"У гілці немає direction: {item.get('text')}")
        name = target_name(item)
        actual[name] = event_count(item)
        if name != "північний" and not direction.get("to_location"):
            fail(f"Гілка {name} не має to_location")

    if actual != expected:
        fail(f"Неправильне розділення. Очікувалось {expected}, отримано {actual}")

    parsed.extend(split_items)

    print("OK: парсер створив 5 подій для перевірки карти.")
    print("1) 8 БПЛА: Херсонщина -> Березнегувате")
    print("2) 3 БПЛА: курс на північ")
    print("3) 2 БПЛА: курс на Шепетівку")
    print("4) 2 БПЛА: район Славутича")
    print("5) 1 БПЛА: курс на Полтаву")
    print("Сума після розділення: 8 повітряних цілей.")
    return parsed


def post_to_map(payload: dict, index: int) -> None:
    payload = dict(payload)
    payload["timestamp"] = datetime.now(timezone.utc).isoformat()
    payload.setdefault("source", "LOCAL 8 TARGET TEST")
    payload.setdefault("username", "eight_air_targets_test")
    payload.setdefault("link", None)
    payload.setdefault("level", "warning")
    payload.setdefault("action", "event_only")
    payload.setdefault("state_kind", "event")

    data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    req = request.Request(
        BACKEND_URL,
        data=data,
        headers={"Content-Type": "application/json"},
        method="POST",
    )

    with request.urlopen(req, timeout=7) as resp:
        body = resp.read().decode("utf-8", errors="replace")

    direction = payload.get("direction") or {}
    print(f"POST {index} OK:", payload.get("category"), "->", direction.get("label", ""), body[:100])


def run_map_check(parsed: list[dict]) -> None:
    print()
    print("Відправляю тестові події на карту...")
    for index, item in enumerate(parsed, start=1):
        post_to_map(item, index)
        time.sleep(1.4)

    print()
    print("На карті має бути:")
    print("- стартова група 8 БПЛА на Березнегувате;")
    print("- потім 4 окремі гілки: 3 на північ, 2 на Шепетівку, 2 на Славутич, 1 на Полтаву;")
    print("- значки мають повертатись і рухатись у своїх напрямках.")


if __name__ == "__main__":
    parsed_events = run_parser_checks()
    try:
        run_map_check(parsed_events)
    except (OSError, error.URLError) as exc:
        print()
        print("Карта зараз не відповідає на 127.0.0.1:8000, тому візуальна відправка пропущена.")
        print("Запусти карту і повтори цей тест через run_test_eight_air_targets_split.bat.")
        print(f"Деталь: {exc}")

    input("Готово. Натисни Enter...")
