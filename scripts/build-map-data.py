#!/usr/bin/env python3
"""Build compact offline Natural Earth GeoJSON layers for Love of Humanity.

The source GeoJSON is fetched from a pinned Natural Earth Vector release.
Only major road classes are retained; detailed streets belong in optional OSM
regional packs and are intentionally not part of the global base.
"""
from __future__ import annotations
import json
import pathlib
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parents[1]
OUT = ROOT / "public" / "data" / "map" / "layers"
TAG = "v5.1.2"
BASE = f"https://raw.githubusercontent.com/nvkelso/natural-earth-vector/{TAG}/geojson/"
SOURCES = {
    "water": ["ne_110m_lakes.geojson"],
    "rivers": ["ne_110m_rivers_lake_centerlines.geojson"],
    "boundaries": ["ne_110m_admin_0_boundary_lines_land.geojson",
                   "ne_110m_admin_1_states_provinces_lines.geojson"],
    "roads": ["ne_10m_roads.geojson"],
    "railways": ["ne_10m_railroads.geojson"],
    "settlements": ["ne_10m_populated_places_simple.geojson"],
}
MAJOR_ROADS = {"Major Highway", "Secondary Highway", "Road", "Beltway", "Major Road"}
def fetch(name: str) -> dict:
    request = urllib.request.Request(BASE + name, headers={"User-Agent": "LoveOfHumanity-MapData/1.0"})
    with urllib.request.urlopen(request, timeout=90) as response:
        return json.loads(response.read().decode("utf-8"))
def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    manifest = {
        "dataset": "Natural Earth Vector",
        "release": TAG,
        "license": "Public domain",
        "attribution": "Natural Earth contributors; https://www.naturalearthdata.com/",
        "prepared_by": "scripts/build-map-data.py",
        "layers": {},
        "notes": [
            "Global base is generalized for offline overview use.",
            "Global roads retain major classes only; local streets and local waterways require optional regional OSM packs.",
            "Administrative boundaries preserve source feature properties; disputed boundaries are not independently adjudicated."
        ]
    }
    for layer, files in SOURCES.items():
        features = []
        for filename in files:
            data = fetch(filename)
            if data.get("type") != "FeatureCollection" or not isinstance(data.get("features"), list):
                raise ValueError(f"Invalid GeoJSON source: {filename}")
            incoming = data["features"]
            if layer == "roads":
                incoming = [f for f in incoming if str((f.get("properties") or {}).get("type", "")) in MAJOR_ROADS]
            features.extend(incoming)
            manifest["layers"].setdefault(layer, []).append({
                "file": filename,
                "url": BASE + filename,
                "features": len(incoming)
            })
        target = OUT / f"{layer}.geojson"
        target.write_text(json.dumps({"type": "FeatureCollection", "features": features},
                                     ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        manifest["layers"][layer] = {
            "sources": manifest["layers"].get(layer, []),
            "features": len(features),
            "bytes": target.stat().st_size
        }
        print(f"{target.relative_to(ROOT)}: {len(features)} features, {target.stat().st_size} bytes")
    (OUT.parent / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
if __name__ == "__main__":
    main()
