#!/usr/bin/env python3
"""Validate the generated offline map pack before it is bundled."""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / "public" / "data" / "map"
LAYERS = ("water", "rivers", "boundaries", "roads", "railways", "settlements")
SUPPORTED = {"Point", "MultiPoint", "LineString", "MultiLineString", "Polygon", "MultiPolygon", "GeometryCollection"}

def walk_geometry(geometry):
    if geometry is None:
        return
    kind = geometry.get("type")
    if kind not in SUPPORTED:
        raise ValueError(f"Unsupported geometry type: {kind}")
    if kind == "GeometryCollection":
        for child in geometry.get("geometries", []):
            walk_geometry(child)

def main():
    folder = ROOT / "layers"
    counts = {}
    for layer in LAYERS:
        path = folder / f"{layer}.geojson"
        if not path.is_file():
            raise SystemExit(f"Missing required offline layer: {path}")
        data = json.loads(path.read_text(encoding="utf-8"))
        if data.get("type") != "FeatureCollection" or not isinstance(data.get("features"), list):
            raise SystemExit(f"{path.name} is not a GeoJSON FeatureCollection")
        features = data["features"]
        if not features:
            raise SystemExit(f"{path.name} contains no features")
        for feature in features:
            if feature.get("type") != "Feature":
                raise SystemExit(f"{path.name} contains a non-Feature item")
            walk_geometry(feature.get("geometry"))
        counts[layer] = len(features)
    attractions = ROOT / "attractions.json"
    if not attractions.is_file():
        raise SystemExit("Missing offline attraction search index")
    poi = json.loads(attractions.read_text(encoding="utf-8"))
    if poi.get("dataset") not in ("Curated offline landmark and attraction index", "Curated and Wikidata global offline attraction index") or poi.get("version") not in (1, 2, 3) or not isinstance(poi.get("features"), list):
        raise SystemExit("Invalid offline attraction index metadata")
    if not poi["features"]:
        raise SystemExit("Offline attraction index is empty")
    seen = set()
    for item in poi["features"]:
        if not isinstance(item.get("name"), str) or not item["name"].strip():
            raise SystemExit("Attraction is missing a display name")
        if not isinstance(item.get("name_en"), str) or not item["name_en"].strip():
            raise SystemExit(f"Attraction {item.get('name')} is missing an English name")
        if not isinstance(item.get("aliases"), list) or any(not isinstance(alias, str) or not alias.strip() for alias in item.get("aliases", [])):
            raise SystemExit(f"Attraction {item.get('name')} has invalid aliases")
        lat, lon = item.get("latitude"), item.get("longitude")
        if not isinstance(lat, (int, float)) or not isinstance(lon, (int, float)) or not (-90 <= lat <= 90) or not (-180 <= lon <= 180):
            raise SystemExit(f"Attraction {item.get('name')} has invalid coordinates")
        key = (item["name"], lat, lon)
        if key in seen:
            raise SystemExit(f"Duplicate attraction record: {item['name']}")
        seen.add(key)
    # Regression checks for distinct landmarks that must not collapse into one search result.
    by_name = {item["name"]: item for item in poi["features"]}
    required = ("天安门城楼", "天安门广场", "吉萨金字塔群", "胡夫金字塔", "雷尼斯黑沙滩", "大堡礁")
    missing = [name for name in required if name not in by_name]
    if missing:
        raise SystemExit(f"Missing landmark search regression records: {', '.join(missing)}")
    gate = by_name["天安门城楼"]
    square = by_name["天安门广场"]
    if "天安门" not in gate["aliases"] or (gate["latitude"], gate["longitude"]) == (square["latitude"], square["longitude"]):
        raise SystemExit("Tiananmen Gate and Square must remain separately searchable")
    if "胡夫金字塔" in by_name["吉萨金字塔群"]["aliases"]:
        raise SystemExit("Khufu Pyramid must not be an alias of the entire Giza complex")
    black_beach = by_name["雷尼斯黑沙滩"]
    black_beach_aliases = {alias.casefold() for alias in black_beach["aliases"]}
    black_beach_english = str(black_beach.get("name_en", "")).casefold()
    if (black_beach.get("wikidata_id") != "Q115641739"
            or "冰岛黑沙滩" not in black_beach["aliases"]
            or ("reynisfjara" not in black_beach_aliases and black_beach_english != "reynisfjara")):
        raise SystemExit("Reynisfjara must support Chinese descriptive and English-name search")
    great_barrier = by_name["大堡礁"]
    if great_barrier.get("wikidata_id") != "Q7343" or great_barrier.get("category") != "reef" or not {"Great Barrier Reef", "澳大利亚珊瑚礁"}.issubset(set(great_barrier["aliases"])):
        raise SystemExit("Great Barrier Reef must remain searchable by Chinese and English names")
    if len(poi["features"]) > 10000:
        raise SystemExit("Global curated attraction index exceeds the 10,000-record budget")
    if attractions.stat().st_size > 2 * 1024 * 1024:
        raise SystemExit("Global curated attraction index exceeds the 2 MiB bundle budget")
    print(f"Offline attraction index valid: {len(poi['features'])} attractions")
    manifest = ROOT / "manifest.json"
    if not manifest.is_file():
        raise SystemExit("Missing map data provenance manifest")
    metadata = json.loads(manifest.read_text(encoding="utf-8"))
    if metadata.get("license") != "Public domain" or not metadata.get("release"):
        raise SystemExit("Map data manifest is missing release/license metadata")
    attraction_manifest = metadata.get("attractions", {})
    if attraction_manifest.get("file") != "attractions.json" or attraction_manifest.get("features") != len(poi["features"]):
        raise SystemExit("Attraction index provenance is missing or inconsistent")
    dem = ROOT.parent / "earth-dem-5min.u16"
    expected_dem_bytes = 4320 * 2160 * 2
    if not dem.is_file() or dem.stat().st_size != expected_dem_bytes:
        raise SystemExit(f"Missing/invalid real DEM: expected {expected_dem_bytes} bytes at {dem}")
    if not isinstance(metadata.get("dem"), dict) or metadata["dem"].get("dimensions") != [4320, 2160]:
        raise SystemExit("DEM provenance metadata is missing or invalid")
    print("Offline map pack valid:", ", ".join(f"{k}={v}" for k, v in counts.items()),
          f"DEM={dem.stat().st_size} bytes")

if __name__ == "__main__":
    main()
