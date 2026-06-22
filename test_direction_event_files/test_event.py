from __future__ import annotations

import json
from urllib import request
from datetime import datetime, timezone

payload = {
    "timestamp": datetime.now(timezone.utc).isoformat(),
    "source": "Тестове повідомлення",
    "username": "test",
    "link": None,
    "regions": ["Київська область", "Черкаська область", "Полтавська область"],
    "category": "БПЛА",
    "keywords": ["бпла", "шахед"],
    "level": "warning",
    "text": "Тест: згадка про БПЛА для Київської, Черкаської та Полтавської областей.",
}

req = request.Request(
    "http://127.0.0.1:8000/api/event",
    data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
    headers={"Content-Type": "application/json"},
    method="POST",
)

with request.urlopen(req, timeout=5) as response:
    print(response.read().decode("utf-8"))
