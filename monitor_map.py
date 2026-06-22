from __future__ import annotations

import json
import os
import asyncio
import time
from urllib import request, error

from dotenv import load_dotenv
from telethon import TelegramClient, events
from telethon.sessions import StringSession

from parser import contextualize_followup_direction, moving_target_context_descriptor, parse_messages_for_map

load_dotenv()

API_ID = os.getenv("API_ID")
API_HASH = os.getenv("API_HASH")
STRING_SESSION = os.getenv("STRING_SESSION")
BACKEND_URL = os.getenv("BACKEND_URL", "http://127.0.0.1:8000/api/event")

if not API_ID or not API_HASH or not STRING_SESSION:
    raise RuntimeError("Перевір .env: мають бути API_ID, API_HASH і STRING_SESSION.")

API_ID = int(API_ID)

CHANNELS = [
    "kpszsu",
    "vanek_nikolaev",
    "mon1tor_ua",
    "patriot_monitoring",
]

client = TelegramClient(StringSession(STRING_SESSION), API_ID, API_HASH)
RECENT_TARGET_CONTEXT: dict[int, tuple[float, dict]] = {}
TARGET_CONTEXT_TTL_SECONDS = 30 * 60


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
    except error.URLError as exc:
        print(f"Не вдалося передати подію на карту: {exc}")


@client.on(events.NewMessage(chats=CHANNELS))
@client.on(events.MessageEdited(chats=CHANNELS))
async def handler(event):
    text = event.raw_text or ""
    chat = await event.get_chat()
    source_title = getattr(chat, "title", "Невідомий канал")
    source_username = getattr(chat, "username", None)
    link = f"https://t.me/{source_username}/{event.message.id}" if source_username else None

    context_key = int(event.chat_id or 0)
    parsed_items = parse_messages_for_map(text, source=source_title, username=source_username, link=link)
    if not parsed_items:
        previous = RECENT_TARGET_CONTEXT.get(context_key)
        if previous and time.time() - previous[0] <= TARGET_CONTEXT_TTL_SECONDS:
            contextual_text = contextualize_followup_direction(text, previous[1])
            if contextual_text:
                parsed_items = parse_messages_for_map(
                    contextual_text,
                    source=source_title,
                    username=source_username,
                    link=link,
                )
                for parsed in parsed_items:
                    parsed["text"] = text
    if not parsed_items:
        return

    for parsed in parsed_items:
        if moving_target_context_descriptor(parsed):
            RECENT_TARGET_CONTEXT[context_key] = (time.time(), parsed)

    for parsed in parsed_items:
        print("\n" + "=" * 80)
        print(f"Джерело: {source_title}")
        print(f"Категорія: {parsed['category']}")
        print(f"Рівень: {parsed['level']}")
        print(f"Регіони: {', '.join(parsed['regions']) if parsed['regions'] else 'не визначено'}")
        print(text)
        print("=" * 80)
        post_event(parsed)

    categories = ", ".join(item["category"] for item in parsed_items)
    regions = ", ".join(sorted({region for item in parsed_items for region in item.get("regions", [])})) or "не визначено"
    msg = (
        f"⚠️ Подія для карти\n\n"
        f"Джерело: {source_title}\n"
        f"Категорія: {categories}\n"
        f"Регіони: {regions}\n"
    )
    if link:
        msg += f"Посилання: {link}\n"
    msg += f"\n{text}"
    await client.send_message("me", msg)

async def main():
    print("Запуск monitor_map.py...")
    print("Безпечний режим: карта показує лише області/міста, без векторів і точного трекінгу цілей.")
    await client.connect()

    if not await client.is_user_authorized():
        print("STRING_SESSION не авторизована або неправильна.")
        print("Створи нову сесію через create_session_qr.py.")
        return

    print("Підключено успішно.")
    print(f"Передаю події на: {BACKEND_URL}")
    print("Слухаю канали:")
    for channel in CHANNELS:
        print(f"- {channel}")
    print("\nДля зупинки натисни CTRL + C.")

    await client.run_until_disconnected()


if __name__ == "__main__":
    asyncio.run(main())

