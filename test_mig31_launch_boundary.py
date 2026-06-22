from __future__ import annotations

import argparse
import json
import os
import sys
from urllib import request, error

from parser import parse_messages_for_map

TEST_TEXT = """Вся Україна - ракетна небезпека!
🛫 Зафіксовано зліт МіГ-31К!"""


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
            print(f"[POST OK] {resp.status} {body[:200]}")
        return True
    except error.URLError as exc:
        print(f"[POST WARN] Не вдалося передати подію на карту: {exc}")
        print("[POST INFO] Перевір, що карта запущена на http://127.0.0.1:8000")
        return False


def fail(message: str, code: int = 1) -> int:
    print(f"[FAIL] {message}")
    return code


def main() -> int:
    argp = argparse.ArgumentParser(
        description="Тест: 'Вся Україна - ракетна небезпека! Зафіксовано зліт МіГ-31К!'"
    )
    argp.add_argument(
        "--no-post",
        action="store_true",
        help="Тільки перевірити parser.py, не відправляти подію на карту.",
    )
    argp.add_argument(
        "--url",
        default=os.getenv("BACKEND_URL", "http://127.0.0.1:8000/api/event"),
        help="URL прийому подій карти.",
    )
    args = argp.parse_args()

    print("=" * 90)
    print("ТЕСТОВЕ ПОВІДОМЛЕННЯ:")
    print(TEST_TEXT)
    print("=" * 90)

    items = parse_messages_for_map(
        TEST_TEXT,
        source="TEST_MIG31K_LAUNCH_BOUNDARY",
        username="local_test",
        link=None,
    )

    if not items:
        return fail("Парсер нічого не повернув.", 1)

    print(f"[OK] Парсер повернув подій: {len(items)}")
    print(json.dumps(items, ensure_ascii=False, indent=2))

    if len(items) > 2:
        return fail("Занадто багато подій. Для такого тексту не має бути розкидання по всій Україні.", 2)

    main_item = items[0]
    category = str(main_item.get("category", ""))
    text_all = json.dumps(main_item, ensure_ascii=False).lower()

    if "міг-31к" not in category.lower() and "mig-31k" not in category.lower():
        return fail(f"Невірна категорія: {category}. Очікується 'Авіація / МіГ-31К'.", 3)

    bad_words = ["крилаті ракети", "балістика", "ракети по всій", "пуски / загроза"]
    if any(word in category.lower() for word in bad_words):
        return fail(f"Подія помилково стала ракетною категорією: {category}", 4)

    regions = main_item.get("regions") or []
    if len(regions) > 4:
        return fail(f"Подія розкинулась на багато регіонів: {regions}", 5)

    direction = main_item.get("direction") or {}
    if not direction:
        return fail("Немає direction. Літак не зможе рухатись до пускового рубежу.", 6)

    if not direction.get("aircraft_launch_boundary"):
        return fail("Немає direction.aircraft_launch_boundary=True.", 7)

    if not direction.get("from_location"):
        return fail("Немає from_location — немає стартової точки літака.", 8)

    if not direction.get("to_location"):
        return fail("Немає to_location — немає пускового рубежу.", 9)

    eta = direction.get("eta_minutes") or direction.get("etaMinutes")
    if not isinstance(eta, (int, float)) or eta <= 0:
        return fail(f"Невірний eta_minutes: {eta}", 10)

    duration_ms = direction.get("duration_ms") or direction.get("durationMs")
    if not isinstance(duration_ms, (int, float)) or duration_ms <= 0:
        return fail(f"Невірний duration_ms: {duration_ms}", 11)

    boundaries = direction.get("launch_boundaries") or []
    if not isinstance(boundaries, list) or len(boundaries) < 2:
        return fail("Не знайдені пускові рубежі launch_boundaries.", 12)

    names = " ".join(str(b.get("name", "")) for b in boundaries).lower()
    expected_parts = ["саваслей", "тамбов", "липец", "волгоград"]
    # Не всі назви можуть бути в одному тесті залежно від версії, але хоча б 2 мають бути.
    hit_count = sum(1 for part in expected_parts if part in names or part.replace("е", "є") in names)
    if hit_count < 2:
        return fail(f"Пускові рубежі є, але не схожі на потрібні: {names}", 13)

    print("[OK] Категорія правильна: Авіація / МіГ-31К.")
    print("[OK] Не створюються ракети по всій Україні.")
    print("[OK] Є стартова точка літака, пусковий рубіж, ETA та launch_boundaries.")
    print(f"[OK] ETA: {eta} хв, duration_ms: {duration_ms}")

    if args.no_post:
        print("[INFO] --no-post: на карту не відправляю.")
        return 0

    print(f"[INFO] Відправляю подію на карту: {args.url}")
    sent = 0
    for item in items:
        if post_event(item, args.url):
            sent += 1

    if sent:
        print(f"[OK] Відправлено подій на карту: {sent}")
        print("[INFO] На карті має з’явитися МіГ-31К, який рухається до пускового рубежу, з одним ETA-бейджем.")
        return 0

    return 14


if __name__ == "__main__":
    raise SystemExit(main())
