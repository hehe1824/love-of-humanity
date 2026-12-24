#!/usr/bin/env python3
"""Validate the generated offline map pack before it is bundled."""
import gzip
import hashlib
import json
import re
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / "public" / "data" / "map"
LAYERS = ("water", "coastlines", "boundaries", "roads", "railways", "settlements")
SUPPORTED = {"Point", "MultiPoint", "LineString", "MultiLineString", "Polygon", "MultiPolygon", "GeometryCollection"}


def walk_coordinates(coordinates, layer_name):
    if not isinstance(coordinates, list) or not coordinates:
        raise ValueError(f"{layer_name} contains an empty or malformed coordinate array")
    if len(coordinates) >= 2 and type(coordinates[0]) in (int, float) and type(coordinates[1]) in (int, float):
        lon, lat = coordinates[0], coordinates[1]
        if not (-180 <= lon <= 180 and -90 <= lat <= 90):
            raise ValueError(f"{layer_name} contains out-of-range coordinates: {lon}, {lat}")
        return
    for child in coordinates:
        walk_coordinates(child, layer_name)


def walk_geometry(geometry, layer_name="GeoJSON"):
    if geometry is None:
        return
    if not isinstance(geometry, dict):
        raise ValueError(f"{layer_name} contains a malformed geometry object")
    kind = geometry.get("type")
    if kind not in SUPPORTED:
        raise ValueError(f"Unsupported geometry type in {layer_name}: {kind}")
    if kind == "GeometryCollection":
        children = geometry.get("geometries")
        if not isinstance(children, list):
            raise ValueError(f"{layer_name} has a malformed GeometryCollection")
        for child in children:
            walk_geometry(child, layer_name)
    else:
        walk_coordinates(geometry.get("coordinates"), layer_name)


def validate_regional_dem():
    folder = ROOT.parent / "dem-regions"
    manifest_path = folder / "manifest.json"
    if not folder.exists() and not manifest_path.exists():
        print("No optional regional DEM packs configured; global 5' DEM remains the fallback")
        return
    if not manifest_path.is_file():
        raise SystemExit("Regional DEM directory exists without manifest.json")
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    if manifest.get("dataset") != "NOAA ETOPO 2022 global relief model" or not isinstance(manifest.get("regions"), list) or not manifest["regions"]:
        raise SystemExit("Regional DEM manifest has invalid dataset metadata or no regions")
    region_names = set()
    total_tiles = 0
    for region in manifest["regions"]:
        name = region.get("name")
        if not isinstance(name, str) or re.fullmatch(r"[a-z0-9_-]{1,64}", name) is None or name in region_names:
            raise SystemExit(f"Invalid or duplicate regional DEM name: {name}")
        region_names.add(name)
        if region.get("resolution") != "1 arc-minute" or region.get("encoding") != "little-endian uint16; -11000m to +9000m":
            raise SystemExit(f"Unsupported regional DEM format for {name}")
        dimensions = region.get("dimensions")
        if not isinstance(dimensions, list) or len(dimensions) != 2:
            raise SystemExit(f"Invalid regional DEM dimensions for {name}")
        width, height = dimensions
        if type(width) is not int or type(height) is not int or width < 2 or height < 2:
            raise SystemExit(f"Invalid regional DEM dimensions for {name}")
        if width > 8192 or height > 8192 or width * height > 16_777_216:
            raise SystemExit(f"Regional DEM dimensions exceed runtime GPU texture budget for {name}")
        if region.get("tile_size") != 256 or region.get("tile_overlap_samples") != 1:
            raise SystemExit(f"Unsupported regional DEM tile layout for {name}")
        spacing = region.get("sample_spacing_degrees")
        bounds = region.get("sample_bounds")
        if not isinstance(spacing, list) or len(spacing) != 2 or any(not isinstance(v, (int, float)) or v <= 0 for v in spacing):
            raise SystemExit(f"Invalid sample spacing for regional DEM {name}")
        if not isinstance(bounds, dict) or not all(type(bounds.get(k)) in (int, float) for k in ("west", "east", "south", "north")):
            raise SystemExit(f"Invalid actual sample bounds for regional DEM {name}")
        if not (-180 <= bounds["west"] < bounds["east"] <= 180 and -90 <= bounds["south"] < bounds["north"] <= 90):
            raise SystemExit(f"Invalid actual sample bounds for regional DEM {name}")
        tiles = region.get("tiles")
        if not isinstance(tiles, list) or not tiles:
            raise SystemExit(f"Regional DEM {name} contains no tiles")
        stride = 255
        expected_x = set(range(0, width - 1, stride))
        expected_y = set(range(0, height - 1, stride))
        tile_positions = set()
        tile_names = set()
        for tile in tiles:
            if not isinstance(tile, dict):
                raise SystemExit(f"Invalid tile entry in region {name}")
            filename = tile.get("file")
            if (not isinstance(filename, str) or re.fullmatch(r"y[0-9]{4}-x[0-9]{4}\.u16", filename) is None or filename in tile_names):
                raise SystemExit(f"Invalid/duplicate tile filename in region {name}")
            tile_names.add(filename)
            tw, th = tile.get("width"), tile.get("height")
            if not isinstance(tw, int) or not isinstance(th, int) or not (2 <= tw <= 256 and 2 <= th <= 256):
                raise SystemExit(f"Invalid tile dimensions for {name}/{filename}")
            if type(tile.get("x")) is not int or type(tile.get("y")) is not int or tile["x"] < 0 or tile["y"] < 0:
                raise SystemExit(f"Invalid tile offsets for {name}/{filename}")
            x0, y0 = tile["x"], tile["y"]
            if x0 not in expected_x or y0 not in expected_y or (x0, y0) in tile_positions:
                raise SystemExit(f"Unexpected/duplicate tile grid position: {name}/{filename}")
            tile_positions.add((x0, y0))
            if tw != min(256, width - x0) or th != min(256, height - y0):
                raise SystemExit(f"Tile dimensions do not match the regional grid: {name}/{filename}")
            expected = tw * th * 2
            if tile.get("bytes") != expected:
                raise SystemExit(f"Tile byte metadata mismatch: {name}/{filename}")
            path = folder / name / filename
            if not path.is_file() or path.stat().st_size != expected:
                raise SystemExit(f"Missing/invalid regional DEM tile: {path}")
            digest = hashlib.sha256(path.read_bytes()).hexdigest()
            if digest != tile.get("sha256"):
                raise SystemExit(f"Regional DEM tile checksum mismatch: {path}")
            total_tiles += 1
        expected_positions = {(x, y) for y in expected_y for x in expected_x}
        if tile_positions != expected_positions:
            missing = len(expected_positions - tile_positions)
            extra = len(tile_positions - expected_positions)
            raise SystemExit(f"Regional DEM {name} tile coverage is incomplete (missing={missing}, extra={extra})")
    print(f"Regional DEM packs valid: {len(region_names)} region(s), {total_tiles} tile(s)")


def geonames_shard_for_initial(initial):
    return ((ord(initial[0]) * 2654435761) & 0xFFFFFFFF) >> 24


def validate_geonames_shards():
    folder = ROOT / "geonames"
    manifest_path = folder / "manifest.json"
    if not manifest_path.is_file():
        raise SystemExit("Missing on-demand GeoNames shard manifest")
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    if (manifest.get("dataset") != "GeoNames offline gazetteer"
            or manifest.get("shard_count") != 256
            or manifest.get("shard_algorithm") != "multiplicative-hash-v1"
            or not isinstance(manifest.get("generated_records"), int)
            or not isinstance(manifest.get("shards"), list)
            or len(manifest["shards"]) != 256):
        raise SystemExit("GeoNames shard manifest metadata is invalid")
    seen_ids = set()
    total_memberships = 0
    total_shard_bytes = 0
    for shard in manifest["shards"]:
        shard_id = shard.get("id")
        filename = shard.get("file")
        if type(shard_id) is not int or not 0 <= shard_id < 256 or shard_id in seen_ids:
            raise SystemExit(f"Invalid or duplicate GeoNames shard id: {shard_id}")
        seen_ids.add(shard_id)
        if not isinstance(filename, str) or re.fullmatch(r"shard-[0-9a-f]{2}\.json\.gz", filename) is None:
            raise SystemExit(f"Invalid GeoNames shard filename: {filename}")
        path = folder / filename
        if not path.is_file() or type(shard.get("bytes")) is not int or path.stat().st_size != shard["bytes"]:
            raise SystemExit(f"Missing or size-mismatched GeoNames shard: {path}")
        if shard.get("sha256") != hashlib.sha256(path.read_bytes()).hexdigest():
            raise SystemExit(f"GeoNames shard checksum mismatch: {path}")
        total_shard_bytes += path.stat().st_size
        if type(shard.get("records")) is not int or shard["records"] < 0:
            raise SystemExit(f"Invalid record count in GeoNames shard: {filename}")
        try:
            with gzip.open(path, "rt", encoding="utf-8") as stream:
                data = json.load(stream)
        except (OSError, UnicodeError, json.JSONDecodeError) as error:
            raise SystemExit(f"GeoNames shard cannot be decoded: {filename}: {error}") from error
        features = data.get("features") if isinstance(data, dict) else None
        if not isinstance(features, list) or len(features) != shard["records"]:
            raise SystemExit(f"GeoNames shard record count mismatch: {filename}")
        ids = set()
        for item in features:
            if not isinstance(item, dict) or type(item.get("id")) is not int or not isinstance(item.get("n"), str) or not item["n"]:
                raise SystemExit(f"Malformed GeoNames record in {filename}")
            if item["id"] in ids:
                raise SystemExit(f"Duplicate GeoNames record id in {filename}: {item['id']}")
            ids.add(item["id"])
            lat, lon = item.get("lat"), item.get("lon")
            if not isinstance(lat, (int, float)) or not isinstance(lon, (int, float)) or not (-90 <= lat <= 90 and -180 <= lon <= 180):
                raise SystemExit(f"Invalid GeoNames coordinates in {filename}")
            terms = [item["n"], *(item.get("a") or [])]
            initials = set()
            for term in terms:
                if not isinstance(term, str):
                    continue
                normalized = unicodedata.normalize("NFKC", term).casefold().strip()
                if normalized:
                    initials.add(normalized[0])
                    initials.update(token[0] for token in re.split(r"[^\w]+", normalized) if token)
            if shard_id not in {geonames_shard_for_initial(initial) for initial in initials}:
                raise SystemExit(f"GeoNames record is stored in the wrong search shard: {filename}/{item['id']}")
        total_memberships += len(features)
    if seen_ids != set(range(256)):
        raise SystemExit("GeoNames shard manifest does not cover all 256 shard ids")
    if total_memberships < manifest["generated_records"]:
        raise SystemExit("GeoNames shards contain fewer memberships than source records")
    if manifest.get("total_bytes") != total_shard_bytes:
        raise SystemExit("GeoNames shard total byte count does not match the manifest")
    print(f"GeoNames shards valid: {manifest['generated_records']:,} source places, "
          f"{total_memberships:,} searchable entries, {total_shard_bytes / 1024 / 1024:.1f} MiB compressed")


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
            walk_geometry(feature.get("geometry"), path.name)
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
    by_name = {item["name"]: item for item in poi["features"]}
    required = ("天安门城楼", "天安门广场", "吉萨金字塔群", "胡夫金字塔", "雷尼斯黑沙滩", "大堡礁")
    missing = [name for name in required if name not in by_name]
    if missing:
        raise SystemExit(f"Missing landmark search regression records: {', '.join(missing)}")
    gate, square = by_name["天安门城楼"], by_name["天安门广场"]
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
    validate_geonames_shards()
    manifest_path = ROOT / "manifest.json"
    if not manifest_path.is_file():
        raise SystemExit("Missing map data provenance manifest")
    metadata = json.loads(manifest_path.read_text(encoding="utf-8"))
    if metadata.get("license") != "Public domain" or not metadata.get("release"):
        raise SystemExit("Map data manifest is missing release/license metadata")
    layer_metadata = metadata.get("layers", {})
    for layer in LAYERS:
        info = layer_metadata.get(layer, {})
        layer_path = folder / f"{layer}.geojson"
        if (info.get("features") != counts[layer]
                or info.get("bytes") != layer_path.stat().st_size
                or info.get("sha256") != hashlib.sha256(layer_path.read_bytes()).hexdigest()):
            raise SystemExit(f"Map layer provenance/checksum mismatch: {layer}")
    attraction_manifest = metadata.get("attractions", {})
    if (attraction_manifest.get("file") != "attractions.json"
            or attraction_manifest.get("features") != len(poi["features"])
            or attraction_manifest.get("bytes") != attractions.stat().st_size
            or attraction_manifest.get("sha256") != hashlib.sha256(attractions.read_bytes()).hexdigest()):
        raise SystemExit("Attraction index provenance/checksum is missing or inconsistent")
    dem = ROOT.parent / "earth-dem-5min.u16"
    expected_dem_bytes = 4320 * 2160 * 2
    if not dem.is_file() or dem.stat().st_size != expected_dem_bytes:
        raise SystemExit(f"Missing/invalid real DEM: expected {expected_dem_bytes} bytes at {dem}")
    if (not isinstance(metadata.get("dem"), dict)
            or metadata["dem"].get("dimensions") != [4320, 2160]
            or metadata["dem"].get("bytes") != expected_dem_bytes
            or metadata["dem"].get("sha256") != hashlib.sha256(dem.read_bytes()).hexdigest()):
        raise SystemExit("DEM provenance metadata/checksum is missing or invalid")
    validate_regional_dem()
    print("Offline map pack valid:", ", ".join(f"{k}={v}" for k, v in counts.items()),
          f"DEM={dem.stat().st_size} bytes")


if __name__ == "__main__":
    main()
