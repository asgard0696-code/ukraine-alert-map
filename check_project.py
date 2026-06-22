from __future__ import annotations

import importlib.util
import os
import py_compile
from pathlib import Path

ROOT = Path(__file__).resolve().parent

print("=== CHECK PROJECT ===")
print("Folder:", ROOT)

required = [
    "app.py", "monitor_map.py", "parser.py", "ukraine_alarm_api.py",
    "templates/index.html", "static/app.js", ".env",
    "start_map.bat", "start_all_sources.bat", "restart_site.bat",
]

ok = True
for rel in required:
    p = ROOT / rel
    if p.exists():
        print("OK     ", rel)
    else:
        print("MISSING", rel)
        ok = False

print("\nPython syntax:")
for rel in ["app.py", "monitor_map.py", "parser.py", "ukraine_alarm_api.py", "test_ukraine_alarm_api_once.py"]:
    p = ROOT / rel
    if not p.exists():
        continue
    try:
        py_compile.compile(str(p), doraise=True)
        print("OK     ", rel)
    except Exception as exc:
        print("ERROR  ", rel, exc)
        ok = False

print("\nImportant .env keys:")
try:
    from dotenv import dotenv_values
    env = dotenv_values(ROOT / ".env")
except Exception:
    env = {}

for key in ["UKRAINE_ALARM_API_TOKEN", "UKRAINE_ALARM_POLL_SECONDS", "UKRAINE_ALARM_TYPES", "API_ID", "API_HASH", "STRING_SESSION"]:
    val = env.get(key)
    if val:
        shown = "***" if "TOKEN" in key or "HASH" in key or "SESSION" in key else val
        print("OK     ", key, "=", shown)
    else:
        print("MISSING", key)

print("\nRESULT:", "OK" if ok else "CHECK WARNINGS ABOVE")
input("Press Enter...")
