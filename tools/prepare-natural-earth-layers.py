#!/usr/bin/env python3
"""Download and package selected Natural Earth 1:10m vector layers as gzip GeoJSON."""
from __future__ import annotations

import argparse
import gzip
import json
import urllib.request
import zipfile
from io import BytesIO
from pathlib import Path

import shapefile


BASE = "https://www.naturalearthdata.com/http//www.naturalearthdata.com/download/10m"
LAYERS = {
    "coastline": {
        "url": f"{BASE}/physical/ne_10m_coastline.zip",
        "keep": ["scalerank", "featurecla", "name"],
    },
    "admin0-boundaries": {
        "url": f"{BASE}/cultural/ne_10m_admin_0_boundary_lines_land.zip",
        "keep": ["featurecla", "scalerank", "adm0_a3", "name"],
    },
    "admin1-boundaries": {
        "url": f"{BASE}/cultural/ne_10m_admin_1_states_provinces_lines.zip",
        "keep": ["featurecla", "scalerank", "adm0_a3", "adm1_code", "name", "name_en"],
    },
    "rivers": {
        "url": f"{BASE}/physical/ne_10m_rivers_lake_centerlines_scale_rank.zip",
        "keep": ["featurecla", "scalerank", "name", "name_alt"],
    },
    "lakes": {
        "url": f"{BASE}/physical/ne_10m_lakes.zip",
        "keep": ["featurecla", "scalerank", "name"],
    },
    "populated-places": {
        "url": f"{BASE}/cultural/ne_10m_populated_places.zip",
        "keep": ["featurecla", "scalerank", "name", "name_en", "adm0name", "adm0_a3", "pop_max", "rank_max"],
    },
}


def download(url: str, destination: Path) -> None:
    if destination.exists() and destination.stat().st_size > 1000:
        return
    destination.parent.mkdir(parents=True, exist_ok=True)
    request = urllib.request.Request(url, headers={"User-Agent": "LoveOfHumanity/geo-data-builder"})
    with urllib.request.urlopen(request, timeout=90) as response, destination.open("wb") as output:
        while chunk := response.read(1024 * 1024):
            output.write(chunk)
    if destination.stat().st_size < 1000:
        raise RuntimeError(f"Downloaded archive is unexpectedly small: {url}")


def convert_layer(name: str, spec: dict, cache: Path, output: Path) -> dict:
    archive_path = cache / f"{name}.zip"
    download(spec["url"], archive_path)
    with zipfile.ZipFile(archive_path) as archive:
        names = archive.namelist()
        shp_name = next((entry for entry in names if entry.lower().endswith(".shp")), None)
        if not shp_name:
            raise RuntimeError(f"No .shp file in {archive_path}")
        stem = shp_name[:-4]
        def part(extension: str) -> BytesIO:
            match = next((entry for entry in names if entry.lower() == (stem + extension).lower()), None)
            if not match:
                raise RuntimeError(f"Missing {extension} for {shp_name}")
            return BytesIO(archive.read(match))
        reader = shapefile.Reader(shp=part(".shp"), shx=part(".shx"), dbf=part(".dbf"), encoding="utf-8")

        features = []
        fields = [field[0] for field in reader.fields[1:]]
        for item in reader.iterShapeRecords():
            record = {str(key).lower(): value for key, value in zip(fields, item.record)}
            properties = {key: record.get(key) for key in spec["keep"] if key in record}
            geometry = item.shape.__geo_interface__
            if geometry.get("coordinates") is None:
                continue
            features.append({"type": "Feature", "geometry": geometry, "properties": properties})

    collection = {
        "type": "FeatureCollection",
        "name": name,
        "source": "Natural Earth 1:10m",
        "features": features,
    }
    output_path = output / f"{name}.geojson.gz"
    output_path.parent.mkdir(parents=True, exist_ok=True)
    with output_path.open("wb") as raw:
        with gzip.GzipFile(fileobj=raw, mode="wb", compresslevel=9, mtime=0) as compressed:
            compressed.write(json.dumps(collection, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))
    size = output_path.stat().st_size
    return {"name": name, "featureCount": len(features), "compressedBytes": size, "source": spec["url"]}


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--cache-dir", type=Path, default=Path(".cache/natural-earth"))
    parser.add_argument("--output-dir", type=Path, default=Path("public/geodata"))
    args = parser.parse_args()

    manifest = {
        "dataset": "Natural Earth",
        "scale": "1:10m",
        "license": "Public domain",
        "homepage": "https://www.naturalearthdata.com/",
        "layers": [],
    }
    for name, spec in LAYERS.items():
        print(f"Preparing {name}...")
        manifest["layers"].append(convert_layer(name, spec, args.cache_dir, args.output_dir))
    (args.output_dir / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\\n", encoding="utf-8"
    )
    print(json.dumps(manifest, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
