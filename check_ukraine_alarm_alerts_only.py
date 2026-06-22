from __future__ import annotations

import ukraine_alarm_api as a

print("API_BASE:", a.API_BASE)
print("TOKEN_LENGTH:", len(a.API_TOKEN))
print("TOKEN_START:", a.API_TOKEN[:4])
print("TOKEN_END:", a.API_TOKEN[-4:])
print("USE_REGIONS_DICTIONARY:", a.USE_REGIONS_DICTIONARY)
print()

for path in ["/api/v3/alerts", "/api/v3/alerts/status"]:
    print("CHECK", path)
    try:
        data = a.http_json(path, timeout=10)
        if isinstance(data, list):
            print("  OK list:", len(data))
        elif isinstance(data, dict):
            print("  OK dict keys:", list(data.keys())[:10])
        else:
            print("  OK:", type(data).__name__)
    except Exception as exc:
        print("  FAIL:", exc)

print()
print("Якщо CHECK /api/v3/alerts = OK, карта отримує актуальні тривоги.")
print("Запит /api/v3/regions у v86 за замовчуванням вимкнено, щоб не було 401 у консолі.")
input("Готово. Натисни Enter...")
