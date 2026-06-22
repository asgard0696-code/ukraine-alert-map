from __future__ import annotations

import json
from urllib import request

URL = "http://127.0.0.1:8000/api/debug/state"

if __name__ == "__main__":
    try:
        with request.urlopen(URL, timeout=5) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except Exception as exc:
        print("Не вдалося прочитати карту:", exc)
        print("Запусти restart_site.bat і повтори.")
        input("Готово. Натисни Enter...")
        raise SystemExit(1)

    print("=== СТАН КАРТИ / API ===")
    print("active_count:", data.get("active_count"))
    print("active_keys:")
    for key in data.get("active_keys", []):
        print("-", key)
    print()
    print("last_events:")
    for event in data.get("last_events", [])[:5]:
        print("-", event.get("category"), "|", event.get("regions"), "|", event.get("text"))

    input("Готово. Натисни Enter...")
