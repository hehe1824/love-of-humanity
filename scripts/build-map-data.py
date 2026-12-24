#!/usr/bin/env python3
"""Build compact offline Natural Earth GeoJSON layers for Love of Humanity.

The source GeoJSON is fetched from a pinned Natural Earth Vector release.
Only major road classes are retained; detailed streets belong in optional OSM
regional packs and are intentionally not part of the global base.
"""
from __future__ import annotations
import hashlib
import json
import pathlib
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parents[1]
OUT = ROOT / "public" / "data" / "map" / "layers"
TAG = "v5.1.2"
BASE = f"https://raw.githubusercontent.com/nvkelso/natural-earth-vector/{TAG}/geojson/"
SOURCES = {
    "water": ["ne_110m_lakes.geojson", "ne_110m_rivers_lake_centerlines.geojson"],
    "coastlines": ["ne_10m_coastline.geojson"],
    "boundaries": ["ne_110m_admin_0_boundary_lines_land.geojson",
                   "ne_110m_admin_1_states_provinces_lines.geojson"],
    "roads": ["ne_10m_roads.geojson"],
    "railways": ["ne_10m_railroads.geojson"],
    "settlements": ["ne_10m_populated_places_simple.geojson"],
}

MAJOR_ROADS = {"Major Highway", "Secondary Highway", "Road", "Beltway", "Major Road"}

def simplify_line(points: list, tolerance: float) -> list:
    """Iterative Douglas-Peucker simplification in lon/lat degrees."""
    if len(points) <= 2:
        return points
    keep = {0, len(points) - 1}
    stack = [(0, len(points) - 1)]
    tolerance_sq = tolerance * tolerance
    while stack:
        first, last = stack.pop()
        ax, ay = points[first][0], points[first][1]
        bx, by = points[last][0], points[last][1]
        dx, dy = bx - ax, by - ay
        denom = dx * dx + dy * dy
        best_index, best_distance = None, tolerance_sq
        for index in range(first + 1, last):
            px, py = points[index][0], points[index][1]
            if denom:
                t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / denom))
                qx, qy = ax + t * dx, ay + t * dy
            else:
                qx, qy = ax, ay
            distance = (px - qx) ** 2 + (py - qy) ** 2
            if distance > best_distance:
                best_index, best_distance = index, distance
        if best_index is not None:
            keep.add(best_index)
            stack.extend(((first, best_index), (best_index, last)))
    return [points[index] for index in sorted(keep)]

def simplify_geometry(geometry: dict, tolerance: float) -> None:
    kind = geometry.get("type")
    coordinates = geometry.get("coordinates")
    if kind == "LineString" and coordinates:
        geometry["coordinates"] = simplify_line(coordinates, tolerance)
    elif kind == "MultiLineString" and coordinates:
        geometry["coordinates"] = [simplify_line(line, tolerance) for line in coordinates]
    elif kind == "GeometryCollection":
        for child in geometry.get("geometries", []):
            simplify_geometry(child, tolerance)
def fetch(name: str) -> dict:
    request = urllib.request.Request(BASE + name, headers={"User-Agent": "LoveOfHumanity-MapData/1.0"})
    with urllib.request.urlopen(request, timeout=90) as response:
        return json.loads(response.read().decode("utf-8"))
def cached_layers_are_complete() -> bool:
    manifest_path = OUT.parent / "manifest.json"
    attraction_index = OUT.parent / "attractions.json"
    try:
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        if manifest.get("release") != TAG or not isinstance(manifest.get("layers"), dict):
            return False
        for layer in SOURCES:
            info = manifest["layers"].get(layer)
            target = OUT / f"{layer}.geojson"
            if (not isinstance(info, dict) or not target.is_file()
                    or target.stat().st_size != info.get("bytes")
                    or info.get("sha256") != hashlib.sha256(target.read_bytes()).hexdigest()):
                return False
        attraction_info = manifest.get("attractions", {})
        if not attraction_index.is_file() or attraction_info.get("file") != "attractions.json":
            return False
        attraction_data = json.loads(attraction_index.read_text(encoding="utf-8"))
        return (attraction_info.get("bytes") == attraction_index.stat().st_size
                and attraction_info.get("features") == len(attraction_data.get("features", []))
                and attraction_info.get("sha256") == hashlib.sha256(attraction_index.read_bytes()).hexdigest())
    except (OSError, ValueError, TypeError):
        return False


def main() -> None:
    if cached_layers_are_complete():
        print("Natural Earth vector layer cache is complete; skipping source downloads")
        return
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
            "Global roads retain major classes only; small waterways are intentionally omitted.",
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
                def road_type(feature):
                    props = feature.get("properties") or {}
                    return next((str(v) for k, v in props.items() if k.lower() == "type"), "")
                incoming = [f for f in incoming if road_type(f) in MAJOR_ROADS]
                for feature in incoming:
                    if feature.get("geometry"):
                        simplify_geometry(feature["geometry"], 0.025)
            elif layer == "railways":
                for feature in incoming:
                    if feature.get("geometry"):
                        simplify_geometry(feature["geometry"], 0.015)
            features.extend(incoming)
            manifest["layers"].setdefault(layer, []).append({
                "file": filename,
                "url": BASE + filename,
                "features": len(incoming)
            })
        target = OUT / f"{layer}.geojson"
        target.write_text(json.dumps({"type": "FeatureCollection", "features": features},
                                     ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        digest = hashlib.sha256(target.read_bytes()).hexdigest()
        manifest["layers"][layer] = {
            "sources": manifest["layers"].get(layer, []),
            "features": len(features),
            "bytes": target.stat().st_size,
            "sha256": digest
        }
        print(f"{target.relative_to(ROOT)}: {len(features)} features, {target.stat().st_size} bytes")
    attraction_index = OUT.parent / "attractions.json"
    if attraction_index.is_file():
        attraction_data = json.loads(attraction_index.read_text(encoding="utf-8"))
        manifest["attractions"] = {
            "file": "attractions.json",
            "dataset": attraction_data.get("dataset", "project-curated"),
            "version": attraction_data.get("version", 1),
            "build_source": attraction_data.get("build_source", "checked-in curated dataset"),
            "features": len(attraction_data.get("features", [])),
            "bytes": attraction_index.stat().st_size,
            "sha256": hashlib.sha256(attraction_index.read_bytes()).hexdigest(),
            "note": "Curated landmark focus coordinates; not turn-by-turn navigation coordinates."
        }
    (OUT.parent / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
if __name__ == "__main__":
    main()
