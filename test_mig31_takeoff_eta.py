from __future__ import annotations

import argparse
import json
import os
import sys
from urllib import request, error

from parser import parse_messages_for_map

TEST_TEXT = """⚠УВАГА
🚨 Вся Україна - ракетна небезпека!
🛫 Зафіксовано зліт МіГ-31К!"""


def post_event(payload: dict, url: str) -> bool:
    data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    req = request.Request(
        url,
        data=data,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with request.urlopen(req, timeout=5) as resp:
            resp.read()
        return True
    except error.URLError as exc:
        print(f"[WARN] Не вдалося передати подію на карту: {exc}")
        print("[INFO] Перевір, що карта запущена на http://127.0.0.1:8000")
        return False


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Тест події: зліт МіГ-31К без помилкового розкидання ракет по всій Україні."
    )
    parser.add_argument(
        "--no-post",
        action="store_true",
        help="Тільки перевірити парсер, не відправляти подію на карту.",
    )
    parser.add_argument(
        "--url",
        default=os.getenv("BACKEND_URL", "http://127.0.0.1:8000/api/event"),
        help="URL прийому подій карти.",
    )
    args = parser.parse_args()

    items = parse_messages_for_map(
        TEST_TEXT,
        source="TEST: MiG-31K takeoff",
        username="local_test",
        link=None,
    )

    print("=" * 80)
    print("ТЕСТОВЕ ПОВІДОМЛЕННЯ:")
    print(TEST_TEXT)
    print("=" * 80)

    if not items:
        print("[FAIL] Парсер нічого не повернув.")
        return 1

    print(f"[OK] Парсер повернув подій: {len(items)}")
    print(json.dumps(items, ensure_ascii=False, indent=2))

    categories = [str(item.get("category", "")) for item in items]
    all_text = " ".join(categories).lower()

    if "крилат" in all_text or "баліст" in all_text or "ракети" in all_text:
        print("[FAIL] Подія помилково визначилась як ракета/балістика/крилата ракета.")
        print("Очікування: категорія має бути Авіація / МіГ-31К.")
        return 2

    if not any("міг-31к" in cat.lower() or "mig-31k" in cat.lower() for cat in categories):
        print("[FAIL] Не знайдена категорія Авіація / МіГ-31К.")
        return 3

    for item in items:
        regions = item.get("regions") or []
        if len(regions) > 8:
            print("[FAIL] Подія розкинулась на багато регіонів, це схоже на помилку 'вся Україна'.")
            print("Регіони:", regions)
            return 4

    print("[OK] Категорія правильна: МіГ-31К, не ракети по всій Україні.")

    if args.no_post:
        print("[INFO] --no-post: на карту не відправляю.")
        return 0

    print(f"[INFO] Відправляю на карту: {args.url}")
    sent = 0
    for item in items:
        if post_event(item, args.url):
            sent += 1

    if sent:
        print(f"[OK] Відправлено подій на карту: {sent}")
        print("[INFO] У браузері натисни Ctrl+F5 або подивись 'Останні події'.")
        return 0

    return 5


if __name__ == "__main__":
    raise SystemExit(main())
