#!/usr/bin/env python3
"""Expand the curated offline attraction index from Wikidata at build time.

The application itself remains fully offline: this script runs only while building
the package and writes a compact, bundled JSON index. If WDQS is unavailable, the
last checked-in curated index is retained unchanged.
"""
from __future__ import annotations
import json
import re
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
INDEX = ROOT / "public" / "data" / "map" / "attractions.json"
ENDPOINT = "https://query.wikidata.org/sparql"
MAX_RECORDS = 10000
MAX_BYTES = 2 * 1024 * 1024
CLASSES = {
    "Q8502": "mountain", "Q46831": "mountain_range", "Q40080": "beach", "Q34038": "waterfall",
    "Q8072": "volcano", "Q35657": "glacier", "Q8514": "desert", "Q11303": "canyon",
    "Q45776": "fjord", "Q39594": "bay", "Q93242": "reef", "Q4022": "river",
    "Q23397": "lake", "Q23442": "island", "Q35509": "cave",
    "Q46169": "national_park", "Q473972": "protected_area", "Q179049": "nature_reserve",
    "Q22698": "park", "Q177380": "hot_spring", "Q83471": "geyser",
    "Q33506": "museum", "Q839954": "historic_site", "Q39715": "zoo",
    "Q167346": "botanical_garden", "Q194195": "amusement_park", "Q483110": "stadium",
    "Q23413": "castle", "Q1370598": "place_of_worship",
    "Q4989906": "monument", "Q174782": "architectural_structure", "Q12280": "bridge",
    "Q12518": "tower", "Q16560": "lighthouse", "Q33837": "archipelago",
    "Q17350442": "tourist_attraction", "Q9259": "world_heritage_site",
}

def query_wikidata() -> list[dict]:
    values = " ".join(f'(wd:{qid} "{category}")' for qid, category in CLASSES.items())
    query = f"""
    SELECT DISTINCT ?item ?itemLabel ?zh ?en ?coord ?country ?countryLabel ?countryZh ?category
    WHERE {{
      VALUES (?class ?category) {{ {values} }}
      {{
        ?item wdt:P31/wdt:P279* ?class .
      }} UNION {{
        ?item wdt:P1435 wd:Q9259 .
        BIND("world_heritage_site" AS ?category)
      }}
      ?item wdt:P625 ?coord .
      OPTIONAL {{ ?item rdfs:label ?zh FILTER(LANG(?zh)="zh") }}
      OPTIONAL {{ ?item rdfs:label ?en FILTER(LANG(?en)="en") }}
      OPTIONAL {{ ?item wdt:P17 ?country . OPTIONAL {{ ?country rdfs:label ?countryZh FILTER(LANG(?countryZh)="zh") }} }}
      SERVICE wikibase:label {{ bd:serviceParam wikibase:language "en,zh,mul". ?item rdfs:label ?itemLabel . ?country rdfs:label ?countryLabel . }}
    }}
    LIMIT {MAX_RECORDS}
    """
    url = ENDPOINT + "?" + urllib.parse.urlencode({"query": query, "format": "json"})
    request = urllib.request.Request(url, headers={
        "Accept": "application/sparql-results+json",
        "User-Agent": "LoveOfHumanityOfflineMap/1.0 (open-source project)"
    })
    last_error = None
    for attempt in range(3):
        try:
            with urllib.request.urlopen(request, timeout=75) as response:
                payload = json.loads(response.read().decode("utf-8"))
            return payload.get("results", {}).get("bindings", [])
        except Exception as error:
            last_error = error
            if attempt < 2:
                time.sleep(2 ** attempt)
    raise RuntimeError(f"Wikidata Query Service unavailable: {last_error}")

def parse_point(value: str) -> tuple[float, float] | None:
    match = re.fullmatch(r"Point\(([-+0-9.eE]+) ([-+0-9.eE]+)\)", value.strip())
    if not match:
        return None
    lon, lat = float(match.group(1)), float(match.group(2))
    if not (-180 <= lon <= 180 and -90 <= lat <= 90):
        return None
    return lat, lon

def main() -> None:
    if not INDEX.is_file():
        raise SystemExit(f"Missing curated index: {INDEX}")
    original = json.loads(INDEX.read_text(encoding="utf-8"))
    curated = original.get("features", [])
    try:
        bindings = query_wikidata()
    except Exception as error:
        print(f"WARNING: {error}; retaining {len(curated)} checked-in curated records")
        return
    by_key = {(item.get("name_en", "").casefold(), round(item.get("latitude", 0), 4),
               round(item.get("longitude", 0), 4)) for item in curated}
    additions = []
    for row in bindings:
        point = parse_point(row.get("coord", {}).get("value", ""))
        if not point:
            continue
        lat, lon = point
        zh = row.get("zh", {}).get("value", "").strip()
        en = row.get("en", {}).get("value", "").strip()
        label = row.get("itemLabel", {}).get("value", "").strip()
        name_en = en or label
        name = zh or label or name_en
        if not name or not name_en:
            continue
        key = (name_en.casefold(), round(lat, 4), round(lon, 4))
        if key in by_key:
            continue
        by_key.add(key)
        country_en = row.get("countryLabel", {}).get("value", "").strip()\n        country_zh = row.get("countryZh", {}).get("value", "").strip()
        additions.append({
            "name": name, "name_en": name_en, "aliases": [],
            "country": country_zh or country_en, "country_en": country_en,
            "latitude": round(lat, 6), "longitude": round(lon, 6),
            "category": row.get("category", {}).get("value", "tourist_attraction"),
            "wikidata_id": row.get("item", {}).get("value", "").rsplit("/", 1)[-1],
            "source": "Wikidata Query Service",
            "source_url": row.get("item", {}).get("value", ""),
            "source_license": "CC0 (Wikidata structured data)"
        })
    merged = curated + additions
    # Keep curated records first and enforce a deterministic size budget.
    output = dict(original)
    output.update({
        "dataset": "Curated and Wikidata global offline attraction index",
        "version": 3,
        "attribution": "Curated records retain per-record provenance. Wikidata structured data is CC0; see https://www.wikidata.org/wiki/Wikidata:Licensing.",
        "license": "Mixed; per-record source metadata applies",
        "build_source": "Wikidata Query Service; https://query.wikidata.org/sparql",
        "features": merged[:MAX_RECORDS]
    })
    encoded = json.dumps(output, ensure_ascii=False, separators=(",", ":")) + "\n"
    # Never let long-tail expansion break the compact offline bundle.
    while len(encoded.encode("utf-8")) > MAX_BYTES and len(output["features"]) > len(curated):
        output["features"].pop()
        encoded = json.dumps(output, ensure_ascii=False, separators=(",", ":")) + "\n"
    if len(encoded.encode("utf-8")) > MAX_BYTES:
        raise SystemExit(f"Curated attraction index alone exceeds {MAX_BYTES} byte budget")
    INDEX.write_text(json.dumps(output, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Offline attraction index: {len(curated)} curated + {len(additions)} Wikidata = {len(output['features'])} records")

if __name__ == "__main__":
    main()
