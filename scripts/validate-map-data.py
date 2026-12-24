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
    manifest = ROOT / "manifest.json"
    if not manifest.is_file():
        raise SystemExit("Missing map data provenance manifest")
    metadata = json.loads(manifest.read_text(encoding="utf-8"))
    if metadata.get("license") != "Public domain" or not metadata.get("release"):
        raise SystemExit("Map data manifest is missing release/license metadata")
    dem = ROOT.parent.parent / "earth-dem-5min.u16"
    expected_dem_bytes = 4320 * 2160 * 2
    if not dem.is_file() or dem.stat().st_size != expected_dem_bytes:
        raise SystemExit(f"Missing/invalid real DEM: expected {expected_dem_bytes} bytes at {dem}")
    if not isinstance(metadata.get("dem"), dict) or metadata["dem"].get("dimensions") != [4320, 2160]:
        raise SystemExit("DEM provenance metadata is missing or invalid")
    print("Offline map pack valid:", ", ".join(f"{k}={v}" for k, v in counts.items()),
          f"DEM={dem.stat().st_size} bytes")

if __name__ == "__main__":
    main()
