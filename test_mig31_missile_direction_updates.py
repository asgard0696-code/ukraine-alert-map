from __future__ import annotations

import argparse
import json
import os
import sys
import time
from urllib import request, error

from parser import parse_messages_for_map

TEST_CASES = [
    {
        "name": "01 Зліт МіГ-31К / літак до пускових рубежів",
        "text": """Вся Україна - ракетна небезпека!
🛫 Зафіксовано зліт МіГ-31К!""",
        "expect_category_contains": ["МіГ-31К"],
        "expect_direction_flags": ["aircraft_launch_boundary"],
        "expect_eta": True,
        "expect_launch_boundaries": True,
    },
    {
        "name": "02 Кинджал Чернігівщина → Київщина",
        "text": '"Кинджал" на Чернігівщині в напрямку Київщини!',
        "expect_category_contains": ["Балістика"],
        "expect_from_region": "Чернігівська область",
        "expect_to_region": "Київська область",
        "expect_direction_flags": ["missile_direction_update"],
        "expect_eta": True,
    },
    {
        "name": "03 Ракета пройшла через Київщину → Житомир",
        "text": "Ракета пройшла через Київщину у напрямку Житомира.",
        "expect_category_contains": ["Невизначені", "швидкісні"],
        "expect_from_region": "Київська область",
        "expect_to_region": "Житомирська область",
        "expect_to_location": "Житомир",
        "expect_direction_flags": ["missile_direction_update"],
        "expect_eta": True,
    },
    {
        "name": "04 Ракета продовжує рух → Старокостянтинів",
        "text": "🚀Ракета продовжує рух в напрямку Хмельниччини (Старокостянтинів)",
        "expect_category_contains": ["Невизначені", "швидкісні"],
        "expect_to_region": "Хмельницька область",
        "expect_to_location": "Старокостянтинів",
        "expect_direction_flags": ["missile_direction_update"],
        "expect_eta": True,
    },
    {
        "name": "05 Швидкісна ціль Сумщина → Чернігівщина",
        "text": "🚀Швидкісна ціль на Чернігівщину з Сумщини (Мена)",
        "expect_category_contains": ["Невизначені", "швидкісні"],
        "expect_from_region": "Сумська область",
        "expect_to_region": "Чернігівська область",
        "expect_direction_flags": ["missile_direction_update"],
        "expect_eta": True,
    },
    {
        "name": "06 Додатковий приклад: Кинджал Сумщина → Полтавщина",
        "text": '"Кинджал" на Сумщині в напрямку Полтавщини!',
        "expect_category_contains": ["Балістика"],
        "expect_from_region": "Сумська область",
        "expect_to_region": "Полтавська область",
        "expect_direction_flags": ["missile_direction_update"],
        "expect_eta": True,
    },
    {
        "name": "07 Додатковий приклад: ракета через Черкащину → Вінниччина",
        "text": "Ракета пройшла через Черкащину у напрямку Вінниччини.",
        "expect_category_contains": ["Невизначені", "швидкісні"],
        "expect_from_region": "Черкаська область",
        "expect_to_region": "Вінницька область",
        "expect_direction_flags": ["missile_direction_update"],
        "expect_eta": True,
    },
]


def post_event(payload: dict, url: str) -> bool:
    data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    req = request.Request(
        url,
        data=data,
        headers={"Content-Type": "application/json; charset=utf-8"},
        method="POST",
    )
    try:
        with request.urlopen(req, timeout=5) as resp:
            body = resp.read().decode("utf-8", errors="ignore")
            print(f"    [POST OK] {resp.status} {body[:140]}")
        return True
    except error.URLError as exc:
        print(f"    [POST WARN] Не вдалося передати подію на карту: {exc}")
        print("    [POST INFO] Перевір, що карта запущена на http://127.0.0.1:8000")
        return False


def first_event(items: list[dict]) -> dict:
    if not items:
        return {}
    # Якщо parser поверне кілька подій, беремо першу бойову / danger.
    danger = [item for item in items if item.get("level") == "danger"]
    return danger[0] if danger else items[0]


def check_contains(value: str, expected_parts: list[str]) -> bool:
    value_l = str(value or "").lower()
    return any(part.lower() in value_l for part in expected_parts)


def run_case(case: dict) -> tuple[bool, list[dict]]:
    print("\n" + "=" * 100)
    print(case["name"])
    print("-" * 100)
    print(case["text"])

    items = parse_messages_for_map(
        case["text"],
        source="TEST_MIG31_MISSILE_DIRECTION_UPDATES",
        username="local_test",
        link=None,
    )

    print("-" * 100)
    print(json.dumps(items, ensure_ascii=False, indent=2))

    if not items:
        print("[FAIL] parser.py не повернув жодної події.")
        return False, []

    ev = first_event(items)
    category = str(ev.get("category", ""))
    direction = ev.get("direction") or {}

    ok = True

    if "expect_category_contains" in case:
        result = check_contains(category, case["expect_category_contains"])
        print("[OK]" if result else "[FAIL]", "категорія:", category)
        ok = ok and result

    if "expect_from_region" in case:
        actual = direction.get("from_region")
        result = actual == case["expect_from_region"]
        print("[OK]" if result else "[FAIL]", "from_region:", actual)
        ok = ok and result

    if "expect_to_region" in case:
        actual = direction.get("to_region")
        result = actual == case["expect_to_region"]
        print("[OK]" if result else "[FAIL]", "to_region:", actual)
        ok = ok and result

    if "expect_to_location" in case:
        to_location = direction.get("to_location") or {}
        actual = to_location.get("name")
        result = actual == case["expect_to_location"]
        print("[OK]" if result else "[FAIL]", "to_location.name:", actual)
        ok = ok and result

    for flag in case.get("expect_direction_flags", []):
        result = direction.get(flag) is True
        print("[OK]" if result else "[FAIL]", f"direction.{flag}:", direction.get(flag))
        ok = ok and result

    if case.get("expect_eta"):
        eta = direction.get("eta_minutes") or direction.get("etaMinutes")
        duration = direction.get("duration_ms") or direction.get("durationMs")
        result = isinstance(eta, (int, float)) and eta > 0 and isinstance(duration, (int, float)) and duration > 0
        print("[OK]" if result else "[FAIL]", "ETA:", eta, "duration_ms:", duration)
        ok = ok and result

    if case.get("expect_launch_boundaries"):
        lb = direction.get("launch_boundaries") or []
        result = isinstance(lb, list) and len(lb) >= 2
        print("[OK]" if result else "[FAIL]", "launch_boundaries:", len(lb) if isinstance(lb, list) else type(lb))
        ok = ok and result

    return ok, items


def main() -> int:
    argp = argparse.ArgumentParser(
        description="Тест нових можливостей: МіГ-31К, Кинджал, зміна напрямку ракети, ETA, швидкісні цілі."
    )
    argp.add_argument("--no-post", action="store_true", help="Тільки перевірити parser.py, не відправляти на карту.")
    argp.add_argument("--post", action="store_true", help="Відправити тестові події на карту.")
    argp.add_argument("--url", default=os.getenv("BACKEND_URL", "http://127.0.0.1:8000/api/event"))
    argp.add_argument("--delay", type=float, default=1.2, help="Пауза між POST-подіями, сек.")
    args = argp.parse_args()

    print("ТЕСТ НОВИХ МОЖЛИВОСТЕЙ МІГ-31К / КИНДЖАЛ / РАКЕТА / ШВИДКІСНА ЦІЛЬ")
    print("Працює з поточним parser.py у цій папці.")
    print("Для перевірки тільки parser.py: python test_mig31_missile_direction_updates.py --no-post")
    print("Для відправки на карту: run_test_mig31_missile_direction_updates.bat або --post")
    print()

    all_ok = True
    all_items: list[dict] = []

    for case in TEST_CASES:
        ok, items = run_case(case)
        all_ok = all_ok and ok
        all_items.extend(items)

    print("\n" + "=" * 100)
    if all_ok:
        print("[ALL OK] Parser перевірки пройдені.")
    else:
        print("[FAIL] Є помилки в parser-перевірках. Дивись рядки [FAIL] вище.")

    should_post = args.post and not args.no_post
    if should_post:
        print(f"\n[INFO] Відправляю події на карту: {args.url}")
        for item in all_items:
            post_event(item, args.url)
            time.sleep(max(0, args.delay))
        print("[INFO] На карті перевір: трек, напрямок, ETA, відсутність дублювання.")
    else:
        print("[INFO] Події на карту не відправлялись. Для карти запусти з --post або BAT-файл.")

    return 0 if all_ok else 2


if __name__ == "__main__":
    raise SystemExit(main())
