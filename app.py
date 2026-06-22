from __future__ import annotations

import json
import os
import re
import threading
import time
from datetime import datetime, timezone
from difflib import SequenceMatcher
from pathlib import Path
from typing import Any

from fastapi import FastAPI, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from pydantic import BaseModel, ConfigDict, Field

from parser import REGION_CENTERS

APP_DIR = Path(__file__).resolve().parent
EVENT_LOG = APP_DIR / "map_events.jsonl"

app = FastAPI(title="Ukraine Alert Map")
app.mount("/static", StaticFiles(directory=str(APP_DIR / "static")), name="static")
templates = Jinja2Templates(directory=str(APP_DIR / "templates"))


class AlertEvent(BaseModel):
    model_config = ConfigDict(extra="allow")

    timestamp: str | None = None
    source: str = ""
    username: str | None = None
    link: str | None = None
    regions: list[str] = Field(default_factory=list)
    locations: list[dict[str, Any]] = Field(default_factory=list)
    direction: dict[str, Any] | None = None
    category: str = "Інформаційне повідомлення"
    keywords: list[str] = Field(default_factory=list)
    level: str = "info"  # info | warning | danger | clear
    action: str = "event_only"  # set | clear | event_only
    state_kind: str = "event"  # air_alert | event
    text: str = ""


class AirAlertSnapshot(BaseModel):
    source: str = ""
    alerts: list[AlertEvent] = Field(default_factory=list)


API_EVENT_SOURCE = "Ukraine Alert API"
API_EVENT_USERNAME = "ukrainealarm_api"
EXTRA_EVENT_FIELDS = (
    "alert_type",
    "area_level",
    "area_name",
    "parent_region",
    "region_id",
    "started_at",
    "updated_at",
    "ended_at",
)


STATE_REGION_ALIASES = {
    "м. київ": "Київ", "місто київ": "Київ", "київ": "Київ",
    "чернігівська": "Чернігівська область", "чернігівська область": "Чернігівська область", "чернігівщина": "Чернігівська область",
    "сумська": "Сумська область", "сумська область": "Сумська область", "сумщина": "Сумська область",
}

RAION_LEVEL_VALUES = {"raion", "rayon", "district", "район", "райони"}


def _clean_state_name(value: Any) -> str:
    text = str(value or "").strip()
    text = text.replace("ё", "е")
    text = text.replace("ʼ", "’").replace("`", "’").replace("´", "’")
    text = re.sub(r"\s+", " ", text)
    text = re.sub(r"\s*/\s*.*$", "", text).strip()
    return text


def _is_raion_level(value: Any) -> bool:
    text = str(value or "").strip().lower()
    return text in RAION_LEVEL_VALUES or "район" in text


def _looks_like_oblast_or_city(value: str) -> bool:
    low = value.lower()
    return (
        value in REGION_CENTERS
        or value in STATE_REGION_ALIASES.values()
        or low.endswith("область")
        or value in {"Київ", "Севастополь", "АР Крим"}
    )


def normalize_state_key(value: Any, area_level: Any = None) -> str | None:
    """Єдиний ключ стану для області/району на карті.

    Ukraine Alarm API інколи дає район як "Луцький", а GeoJSON/фронтенд
    очікує "Луцький район". Через це стара тривога могла не зніматись.
    """
    text = _clean_state_name(value)
    if not text:
        return None

    low = text.lower()
    canonical = STATE_REGION_ALIASES.get(low, text)

    if _is_raion_level(area_level) and not _looks_like_oblast_or_city(canonical):
        if not canonical.lower().endswith("район"):
            canonical = f"{canonical} район"

    if "район" in canonical.lower() and not canonical.lower().endswith("район"):
        canonical = re.sub(r"\s*район.*$", " район", canonical, flags=re.I).strip()

    return canonical


def canonical_state_key(key: Any, item: dict[str, Any] | None = None) -> str | None:
    item = item or {}
    return normalize_state_key(key, item.get("area_level"))


def is_air_alert_state(item: dict[str, Any] | None) -> bool:
    return bool(item and item.get("state_kind") == "air_alert")


def state_key_variants(value: Any, item: dict[str, Any] | None = None) -> set[str]:
    item = item or {}
    variants: set[str] = set()

    raw = _clean_state_name(value)
    if raw:
        variants.add(raw)

    area_name = _clean_state_name(item.get("area_name"))
    if area_name:
        variants.add(area_name)

    for candidate in list(variants):
        normalized = normalize_state_key(candidate, item.get("area_level"))
        if normalized:
            variants.add(normalized)
            if normalized.lower().endswith(" район"):
                variants.add(re.sub(r"\s+район$", "", normalized, flags=re.I).strip())
            elif _is_raion_level(item.get("area_level")) and not _looks_like_oblast_or_city(normalized):
                variants.add(f"{normalized} район")

    return {v for v in variants if v}


def pop_state_variants(value: Any, item: dict[str, Any] | None = None) -> list[dict[str, Any]]:
    """Видаляє зі state і канонічний ключ, і старі короткі варіанти району."""
    item = item or {}
    candidates = state_key_variants(value, item)
    removed: list[dict[str, Any]] = []

    for key, existing in list(state.items()):
        existing_candidates = state_key_variants(key, existing if isinstance(existing, dict) else {})
        if key in candidates or candidates.intersection(existing_candidates):
            old = state.pop(key, None)
            if old:
                removed.append(old)

    return removed

# state зберігає тільки активний стан областей на карті.
# Для повітряної тривоги стан НЕ очищається по таймеру.
# Область повертається у сірий стан тільки після повідомлення action="clear".
state: dict[str, dict[str, Any]] = {}
events: list[dict[str, Any]] = []
websockets: set[WebSocket] = set()


# Автоматичний запуск Ukraine Alert API разом із сервером карти.
# Тепер не потрібно окремо запускати run_test_ukraine_alarm_api_once.bat,
# щоб обстановка підтягувалась на карту.
AUTO_API_THREAD_STARTED = False


def start_ukraine_alarm_api_background() -> None:
    global AUTO_API_THREAD_STARTED

    enabled = os.getenv("AUTO_START_UKRAINE_ALARM_API", "1").strip().lower()
    if enabled in {"0", "false", "no", "off"}:
        print("AUTO_START_UKRAINE_ALARM_API=0 — автостарт Ukraine Alert API вимкнено.")
        return

    if AUTO_API_THREAD_STARTED:
        return

    AUTO_API_THREAD_STARTED = True

    def runner() -> None:
        # Даємо uvicorn кілька секунд, щоб /api/event уже приймав POST.
        time.sleep(int(os.getenv("UKRAINE_ALARM_START_DELAY_SECONDS", "6")))

        try:
            import ukraine_alarm_api

            print("=" * 70)
            print("AUTO: Ukraine Alert API monitor запущено у фоні разом із картою.")
            print("AUTO: окремо запускати test_ukraine_alarm_api_once.bat більше не потрібно.")
            print("=" * 70)

            ukraine_alarm_api.main()

        except Exception as exc:
            print("=" * 70)
            print(f"AUTO: Ukraine Alert API monitor НЕ запустився: {exc}")
            print("AUTO: перевір .env та токен UKRAINE_ALARM_API_TOKEN.")
            print("=" * 70)

    thread = threading.Thread(target=runner, name="UKRAINE_ALARM_API_BACKGROUND", daemon=True)
    thread.start()


@app.on_event("startup")
async def _auto_start_ukraine_alarm_api_on_startup():
    start_ukraine_alarm_api_background()



def now_utc() -> datetime:
    return datetime.now(timezone.utc)


def write_log(event: dict[str, Any]) -> None:
    with EVENT_LOG.open("a", encoding="utf-8") as file:
        file.write(json.dumps(event, ensure_ascii=False) + "\n")


def build_safe_event(data: dict[str, Any]) -> dict[str, Any]:
    if not data.get("timestamp"):
        data["timestamp"] = now_utc().isoformat()

    safe_event = {
        "timestamp": data["timestamp"],
        "source": data.get("source", ""),
        "username": data.get("username"),
        "link": data.get("link"),
        "regions": data.get("regions", []),
        "locations": data.get("locations", []),
        "direction": data.get("direction"),
        "category": data.get("category", "Інформаційне повідомлення"),
        "keywords": data.get("keywords", []),
        "level": data.get("level", "info"),
        "action": data.get("action", "event_only"),
        "state_kind": data.get("state_kind", "event"),
        "text": data.get("text", ""),
    }

    for key in EXTRA_EVENT_FIELDS:
        value = data.get(key)
        if value not in (None, ""):
            safe_event[key] = value

    return safe_event


def normalized_event_regions(event: dict[str, Any]) -> list[str]:
    normalized_regions: list[str] = []
    area_level = event.get("area_level")

    for raw_region in event.get("regions", []):
        region = normalize_state_key(raw_region, area_level)
        if not region:
            continue
        normalized_regions.append(region)

    # Якщо API передало район/область в area_name, але regions порожній або короткий,
    # все одно нормалізуємо його через ту ж логіку.
    if not normalized_regions and event.get("area_name"):
        region = normalize_state_key(event.get("area_name"), area_level)
        if region:
            normalized_regions.append(region)

    return sorted(set(normalized_regions))


def compact_event_text(value: Any) -> str:
    text = str(value or "").lower().replace("ё", "е")
    text = re.sub(r"https?://\S+|t\.me/\S+", " ", text)
    text = re.sub(r"\b(?:підписатись|підписатися|задонатити|донат|радар)\b.*$", " ", text, flags=re.M)
    text = re.sub(r"[^0-9a-zа-яіїєґ]+", " ", text, flags=re.I)
    return re.sub(r"\s+", " ", text).strip()


def event_category_key(event: dict[str, Any]) -> tuple[str, ...]:
    return tuple(sorted(set(compact_event_text(event.get("category")).split())))


def event_direction_key(event: dict[str, Any]) -> tuple[Any, ...]:
    direction = event.get("direction") or {}
    result: list[Any] = []
    for side in ("from", "to"):
        location = direction.get(f"{side}_location") or direction.get(f"{side}_point") or {}
        name = compact_event_text(location.get("name") or direction.get(f"{side}_region"))
        lat = location.get("lat")
        lon = location.get("lon")
        try:
            coords = (round(float(lat), 2), round(float(lon), 2))
        except (TypeError, ValueError):
            coords = (None, None)
        result.extend((name, *coords))
    result.append(compact_event_text(direction.get("course")))
    result.append(int(direction.get("count") or 1))
    return tuple(result)


def event_timestamp(event: dict[str, Any]) -> datetime:
    raw = event.get("timestamp")
    if raw:
        try:
            return datetime.fromisoformat(str(raw).replace("Z", "+00:00")).astimezone(timezone.utc)
        except (TypeError, ValueError):
            pass
    return now_utc()


def find_duplicate_event(candidate: dict[str, Any]) -> dict[str, Any] | None:
    """Знаходить лише справжній повтор, не блокуючи новий курс або розділення групи."""
    candidate_time = event_timestamp(candidate)
    candidate_text = compact_event_text(candidate.get("text"))
    candidate_regions = tuple(normalized_event_regions(candidate))
    candidate_category = event_category_key(candidate)
    candidate_direction = event_direction_key(candidate)

    for previous in reversed(events[-150:]):
        age_seconds = abs((candidate_time - event_timestamp(previous)).total_seconds())
        if age_seconds > 15 * 60:
            continue

        previous_text = compact_event_text(previous.get("text"))
        if candidate.get("link") and candidate.get("link") == previous.get("link"):
            # Telegram зберігає те саме посилання після редагування допису.
            # Блокуємо лише незмінений повтор; новий курс/локація мають пройти.
            if candidate_text == previous_text and candidate_direction == event_direction_key(previous):
                return previous
            continue
        if candidate_text and candidate_text == previous_text:
            return previous

        if age_seconds > 2 * 60:
            continue
        if candidate_regions != tuple(normalized_event_regions(previous)):
            continue
        if candidate_category != event_category_key(previous):
            continue
        if candidate_direction != event_direction_key(previous):
            continue
        if candidate_text and previous_text and SequenceMatcher(None, candidate_text, previous_text).ratio() >= 0.86:
            return previous

    return None


def is_api_air_alert(event: dict[str, Any] | None) -> bool:
    if not event or event.get("state_kind") != "air_alert":
        return False
    keywords = event.get("keywords", [])
    return (
        event.get("source") == API_EVENT_SOURCE
        or event.get("username") == API_EVENT_USERNAME
        or "ukraine_alarm_api" in keywords
    )


async def broadcast(payload: dict[str, Any]) -> None:
    dead: list[WebSocket] = []
    for ws in websockets:
        try:
            await ws.send_json(payload)
        except Exception:
            dead.append(ws)
    for ws in dead:
        websockets.discard(ws)


@app.get("/", response_class=HTMLResponse)
async def index(request: Request):
    return templates.TemplateResponse(request, "index.html")


@app.get("/api/state")
async def get_state():
    return {
        "generated_at": now_utc().isoformat(),
        "mode": "air_alert_until_clear",
        "centers": REGION_CENTERS,
        "state": state,
        "events": events[-100:][::-1],
    }




@app.get("/api/debug/state")
async def debug_state():
    return {
        "generated_at": now_utc().isoformat(),
        "active_keys": sorted(state.keys()),
        "active_count": len(state),
        "events_count": len(events),
        "last_events": events[-10:][::-1],
    }

@app.post("/api/event")
async def post_event(event: AlertEvent):
    safe_event = build_safe_event(event.model_dump())

    duplicate = find_duplicate_event(safe_event)
    if duplicate:
        return {
            "ok": True,
            "duplicate": True,
            "action": safe_event["action"],
            "regions": safe_event["regions"],
        }

    action = safe_event["action"]
    state_kind = safe_event["state_kind"]

    events.append(safe_event)
    if len(events) > 500:
        del events[:-500]

    normalized_regions = normalized_event_regions(safe_event)
    for raw_region in safe_event["regions"]:
        region = normalize_state_key(raw_region, safe_event.get("area_level"))
        if not region:
            continue

        # Ukraine Alarm API може давати область або район.
        # Не відкидаємо райони, яких немає в REGION_CENTERS:
        # app.js сам фарбує або конкретний район, або всі райони області.
        if action == "clear" and state_kind == "air_alert":
            pop_state_variants(region, safe_event)
            pop_state_variants(raw_region, safe_event)

        elif action == "set" and state_kind == "air_alert":
            safe_event["regions"] = sorted(set(normalized_regions))
            pop_state_variants(region, safe_event)
            state[region] = safe_event

        elif region in REGION_CENTERS:
            pass

    if normalized_regions:
        safe_event["regions"] = sorted(set(normalized_regions))

    write_log(safe_event)

    payload = {
        "type": "update",
        "state": state,
        "event": safe_event,
        "events": events[-100:][::-1],
    }
    await broadcast(payload)
    return {"ok": True, "action": action, "regions": safe_event["regions"]}


@app.post("/api/air_alert_snapshot")
async def post_air_alert_snapshot(snapshot: AirAlertSnapshot):
    # Snapshot з Ukraine Alarm API є джерелом істини для повітряних тривог.
    # Тому синхронізуємо всі state_kind="air_alert", а не лише ті, що мають
    # source="Ukraine Alert API". Це прибирає завислі райони після відбою,
    # наприклад "Луцький" / "Луцький район".
    previous_air_alert_items: dict[str, list[tuple[str, dict[str, Any]]]] = {}
    for key, item in list(state.items()):
        if not is_air_alert_state(item):
            continue
        canonical = canonical_state_key(key, item)
        if not canonical:
            continue
        previous_air_alert_items.setdefault(canonical, []).append((key, item))

    previous_air_alert_keys = set(previous_air_alert_items)
    current_api_keys: set[str] = set()
    changed_events: list[dict[str, Any]] = []

    for alert in snapshot.alerts:
        safe_event = build_safe_event(alert.model_dump())
        safe_event["source"] = safe_event.get("source") or snapshot.source or API_EVENT_SOURCE
        safe_event["username"] = safe_event.get("username") or API_EVENT_USERNAME
        safe_event["action"] = "set"
        safe_event["state_kind"] = "air_alert"

        normalized_regions = normalized_event_regions(safe_event)
        if not normalized_regions:
            continue

        safe_event["regions"] = normalized_regions
        for region in normalized_regions:
            current_api_keys.add(region)
            old_entries = previous_air_alert_items.get(region, [])
            previous_event = old_entries[0][1] if old_entries else state.get(region)

            # Прибираємо старі варіанти ключа: "Луцький" -> "Луцький район",
            # різні апострофи, area_name тощо. Після цього лишається один ключ.
            pop_state_variants(region, safe_event)
            state[region] = safe_event

            if (
                region not in previous_air_alert_keys
                or (previous_event or {}).get("alert_type") != safe_event.get("alert_type")
                or (previous_event or {}).get("area_level") != safe_event.get("area_level")
            ):
                changed_events.append(safe_event)

    cleared_keys = previous_air_alert_keys - current_api_keys
    for region in sorted(cleared_keys):
        old_entries = previous_air_alert_items.get(region, [])
        previous_event = old_entries[0][1] if old_entries else None

        # Видаляємо всі фактичні ключі, які відповідали цьому району/області.
        for old_key, old_item in old_entries:
            pop_state_variants(old_key, old_item)

        if not previous_event:
            continue
        clear_event = dict(previous_event)
        clear_event.update({
            "timestamp": now_utc().isoformat(),
            "regions": [region],
            "level": "clear",
            "action": "clear",
            "state_kind": "air_alert",
            "ended_at": now_utc().isoformat(),
            "text": f"Відбій тривоги: {region}.",
        })
        changed_events.append(clear_event)

    for item in changed_events:
        events.append(item)
        write_log(item)
    if len(events) > 500:
        del events[:-500]

    payload = {
        "type": "update",
        "state": state,
        "events": events[-100:][::-1],
    }
    await broadcast(payload)
    return {
        "ok": True,
        "active_api_alerts": len(current_api_keys),
        "changed": len(changed_events),
        "cleared": len(cleared_keys),
    }


@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    await websocket.accept()
    websockets.add(websocket)
    try:
        await websocket.send_json({
            "type": "hello",
            "centers": REGION_CENTERS,
            "state": state,
            "events": events[-100:][::-1],
        })
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        websockets.discard(websocket)
