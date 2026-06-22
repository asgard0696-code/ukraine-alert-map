from __future__ import annotations

import io
import json
import re
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "ua_settlements_db.json"

GEONAMES_UA_ZIP = "https://download.geonames.org/export/dump/UA.zip"
GEONAMES_ADMIN1 = "https://download.geonames.org/export/dump/admin1CodesASCII.txt"

REGION_MAP = {
    "Cherkasy Oblast": "Черкаська область",
    "Chernihiv Oblast": "Чернігівська область",
    "Chernivtsi Oblast": "Чернівецька область",
    "Dnipropetrovsk Oblast": "Дніпропетровська область",
    "Donetsk Oblast": "Донецька область",
    "Ivano-Frankivsk Oblast": "Івано-Франківська область",
    "Kharkiv Oblast": "Харківська область",
    "Kherson Oblast": "Херсонська область",
    "Khmelnytskyi Oblast": "Хмельницька область",
    "Kirovohrad Oblast": "Кіровоградська область",
    "Kyiv City": "Київ",
    "Kyiv Oblast": "Київська область",
    "Luhansk Oblast": "Луганська область",
    "Lviv Oblast": "Львівська область",
    "Mykolaiv Oblast": "Миколаївська область",
    "Odessa Oblast": "Одеська область",
    "Odesa Oblast": "Одеська область",
    "Poltava Oblast": "Полтавська область",
    "Republic of Crimea": "АР Крим",
    "Rivne Oblast": "Рівненська область",
    "Sevastopol City": "Севастополь",
    "Sumy Oblast": "Сумська область",
    "Ternopil Oblast": "Тернопільська область",
    "Vinnytsia Oblast": "Вінницька область",
    "Volyn Oblast": "Волинська область",
    "Zakarpattia Oblast": "Закарпатська область",
    "Zaporizhzhia Oblast": "Запорізька область",
    "Zhytomyr Oblast": "Житомирська область",
}


def download(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "telegram-alert-map-local/1.0"})
    with urllib.request.urlopen(req, timeout=90) as response:
        return response.read()


def only_useful_alias(value: str) -> bool:
    value = value.strip()
    if len(value) < 3 or len(value) > 64:
        return False
    if re.search(r"[а-яА-ЯіїєґІЇЄҐ]", value):
        return True
    return False


def has_cyrillic(value: str) -> bool:
    return bool(re.search(r"[а-яА-ЯіїєґІЇЄҐ]", value or ""))


def main() -> None:
    print("Завантажую довідник областей GeoNames...")
    admin_text = download(GEONAMES_ADMIN1).decode("utf-8", errors="replace")
    admin_map: dict[str, str] = {}
    for line in admin_text.splitlines():
        parts = line.split("\t")
        if len(parts) < 2 or not parts[0].startswith("UA."):
            continue
        admin_map[parts[0].split(".", 1)[1]] = REGION_MAP.get(parts[1], parts[1])

    print("Завантажую населені пункти України GeoNames...")
    zip_bytes = download(GEONAMES_UA_ZIP)
    with zipfile.ZipFile(io.BytesIO(zip_bytes)) as zf:
        raw = zf.read("UA.txt").decode("utf-8", errors="replace")

    items = []
    seen: set[tuple[str, str, str, str]] = set()
    for line in raw.splitlines():
        parts = line.split("\t")
        if len(parts) < 11:
            continue
        name, alt_names, lat, lon, feature_class, admin1 = parts[1], parts[3], parts[4], parts[5], parts[6], parts[10]
        if feature_class != "P":
            continue

        region = admin_map.get(admin1)
        if not region:
            continue

        aliases = {name}
        for alias in alt_names.split(","):
            if only_useful_alias(alias):
                aliases.add(alias)

        display_name = name
        if not has_cyrillic(display_name):
            cyrillic_aliases = sorted([alias for alias in aliases if has_cyrillic(alias)], key=len)
            if cyrillic_aliases:
                display_name = cyrillic_aliases[0]

        key = (display_name, region, lat, lon)
        if key in seen:
            continue
        seen.add(key)
        items.append({
            "name": display_name,
            "region": region,
            "lat": float(lat),
            "lon": float(lon),
            "aliases": sorted(aliases | {display_name}),
            "source": "geonames",
        })

    OUT.write_text(json.dumps(items, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Готово: {OUT}")
    print(f"Населених пунктів у базі: {len(items)}")


if __name__ == "__main__":
    main()
