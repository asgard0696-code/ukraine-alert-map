from __future__ import annotations

import json
import os
import threading
import time
from datetime import datetime, timezone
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


def normalize_state_key(value: Any) -> str | None:
    if value is None:
        return None
    text = str(value).strip()
    if not text:
        return None
    low = text.lower().replace("ё", "е")
    return STATE_REGION_ALIASES.get(low, text)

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
    for raw_region in event.get("regions", []):
        region = normalize_state_key(raw_region)
        if not region:
            continue
        normalized_regions.append(region)
    return sorted(set(normalized_regions))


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

    action = safe_event["action"]
    state_kind = safe_event["state_kind"]

    events.append(safe_event)
    if len(events) > 500:
        del events[:-500]

    normalized_regions = normalized_event_regions(safe_event)
    for raw_region in safe_event["regions"]:
        region = normalize_state_key(raw_region)
        if not region:
            continue

        # Ukraine Alarm API може давати область або район.
        # Не відкидаємо райони, яких немає в REGION_CENTERS:
        # app.js сам фарбує або конкретний район, або всі райони області.
        if action == "clear" and state_kind == "air_alert":
            state.pop(region, None)
            state.pop(str(raw_region), None)

        elif action == "set" and state_kind == "air_alert":
            safe_event["regions"] = sorted(set(normalized_regions))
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
    previous_api_keys = {key for key, item in state.items() if is_api_air_alert(item)}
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
            previous_event = state.get(region)
            state[region] = safe_event
            if (
                region not in previous_api_keys
                or (previous_event or {}).get("alert_type") != safe_event.get("alert_type")
                or (previous_event or {}).get("area_level") != safe_event.get("area_level")
            ):
                changed_events.append(safe_event)

    for region in sorted(previous_api_keys - current_api_keys):
        previous_event = state.pop(region, None)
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
        "cleared": len(previous_api_keys - current_api_keys),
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
