from __future__ import annotations

from pathlib import Path

import app
from parser import parse_messages_for_map


def one(text: str) -> dict:
    items = parse_messages_for_map(text, source="PATRIOT відстежує", link="https://t.me/test/1")
    assert len(items) == 1, (text, items)
    return items[0]


db_path = Path(__file__).with_name("ua_settlements_db.json")
assert db_path.exists() and db_path.stat().st_size > 7_000_000

launch = one("Пуск БпЛА з Орла")
assert launch["direction"]["from_location"]["name"] == "Орел"
assert launch["direction"]["to_region"] == "Сумська область"

grouped = parse_messages_for_map(
    "Сумщина:\n"
    "БпЛА курсом на Степанівку\n"
    "Запорізька область:\n"
    "БпЛА на Балабине"
)
assert len(grouped) == 2
assert grouped[0]["direction"]["to_location"]["name"] == "Степанівка"
assert grouped[0]["direction"]["to_location"]["region"] == "Сумська область"
assert grouped[1]["direction"]["to_location"]["name"] == "Балабине"
assert grouped[1]["direction"]["to_location"]["region"] == "Запорізька область"

three_regions = parse_messages_for_map(
    "Харківщина:\n"
    "4 БпЛА на Савинці\n\n"
    "Чернігівщина:\n"
    "БпЛА біля Батурина\n\n"
    "Одещина:\n"
    "3 БпЛА на Лиманку"
)
assert len(three_regions) == 3
expected = [
    ("Савинці", "Харківська область"),
    ("Батурин", "Чернігівська область"),
    ("Лиманка", "Одеська область"),
]
for event, (name, region) in zip(three_regions, expected):
    assert event["regions"] == [region]
    assert event["locations"][0]["name"] == name
    assert event["locations"][0]["region"] == region

near = three_regions[1]
assert near["direction"] is None

explosion = one("Вибухи від БпЛА у Бахмачі")
assert explosion["category"] == "Вибухи"
assert explosion["regions"] == ["Чернігівська область"]

original_events = app.events[:]
try:
    app.events[:] = [{
        "timestamp": launch["timestamp"],
        "link": "https://t.me/test/55",
        "regions": ["Сумська область"],
        "category": "БПЛА / Shahed",
        "direction": {"to_region": "Сумська область"},
        "text": "БпЛА на Суми",
    }]
    edited = {
        **app.events[0],
        "text": "БпЛА змінив курс на Полтаву",
        "regions": ["Полтавська область"],
        "direction": {"to_region": "Полтавська область"},
    }
    assert app.find_duplicate_event(edited) is None
    assert app.find_duplicate_event(dict(app.events[0])) is app.events[0]
finally:
    app.events[:] = original_events

monitor_source = Path(__file__).with_name("monitor_map.py").read_text(encoding="utf-8")
assert "events.MessageEdited(chats=CHANNELS)" in monitor_source

print("REAL_TELEGRAM_SCENARIOS_OK")
