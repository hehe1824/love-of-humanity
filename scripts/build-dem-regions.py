#!/usr/bin/env python3
"""Build optional, offline-ready 1-arc-minute regional DEM tiles from NOAA ETOPO 2022.

The global 5' texture remains the always-available fallback. Regional packs are
opt-in and are never downloaded by the running application. Tile edges overlap
by one sample so neighboring tiles share an identical border.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import pathlib
import re
from netCDF4 import Dataset
import numpy as np

ROOT = pathlib.Path(__file__).resolve().parents[1]
SOURCE = "https://www.ngdc.noaa.gov/thredds/fileServer/global/ETOPO2022/60s/60s_surface_elev_netcdf/ETOPO_2022_v1_60s_N90W180_surface.nc"
DOWNLOAD = ROOT / ".cache" / "ETOPO_2022_v1_60s_surface.nc"
OUT_ROOT = ROOT / "public" / "data" / "dem-regions"
TILE_SIZE = 256
MIN_ELEVATION, MAX_ELEVATION = -11000.0, 9000.0


def safe_name(value: str) -> str:
    value = re.sub(r"[^a-zA-Z0-9_-]+", "-", value.strip()).strip("-").lower()
    if not value:
        raise ValueError("Region name must contain letters or digits")
    return value


def load_regions(path: pathlib.Path) -> list[dict]:
    data = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(data, list) or not data:
        raise ValueError("Region configuration must be a non-empty JSON array")
    result, names = [], set()
    for item in data:
        name = safe_name(str(item.get("name", "")))
        if name in names:
            raise ValueError(f"Duplicate region name: {name}")
        names.add(name)
        west, south, east, north = (float(item[k]) for k in ("west", "south", "east", "north"))
        if not (-180 <= west < 180 and -90 <= south < north <= 90 and -180 < east <= 180):
            raise ValueError(f"Invalid bounds for {name}")
        if east <= west:
            raise ValueError(f"{name}: antimeridian-crossing regions must be split into two explicit regions")
        result.append({"name": name, "west": west, "south": south, "east": east, "north": north})
    return result


def nearest_indices(axis: np.ndarray, targets: np.ndarray, label: str) -> np.ndarray:
    ascending = axis[0] < axis[-1]
    ordered = axis if ascending else axis[::-1]
    pos = np.searchsorted(ordered, targets)
    pos = np.clip(pos, 1, len(ordered) - 1)
    left, right = pos - 1, pos
    choose_right = np.abs(ordered[right] - targets) < np.abs(ordered[left] - targets)
    idx = np.where(choose_right, right, left)
    error = np.max(np.abs(ordered[idx] - targets))
    if error > 0.0002:
        raise RuntimeError(f"{label} coordinates do not align with ETOPO 1-arc-minute grid (max error {error})")
    return idx if ascending else (len(axis) - 1 - idx)


def encode(values: np.ndarray) -> bytes:
    if not np.isfinite(values).all():
        raise RuntimeError("ETOPO region contains masked or non-finite elevation samples")
    return np.rint((np.clip(values, MIN_ELEVATION, MAX_ELEVATION) - MIN_ELEVATION)
                   / (MAX_ELEVATION - MIN_ELEVATION) * 65535.0).astype("<u2").tobytes()


def build_region(ds: Dataset, zvar, lat: np.ndarray, lon: np.ndarray, region: dict) -> dict:
    step_lat = float(np.median(np.abs(np.diff(lat))))
    step_lon = float(np.median(np.abs(np.diff(lon))))
    if abs(step_lat - 1 / 60) > 0.0002 or abs(step_lon - 1 / 60) > 0.0002:
        raise RuntimeError(f"Regional tiles require 1-arc-minute source data; got {step_lat}, {step_lon}")
    width = int(round((region["east"] - region["west"]) / step_lon)) + 1
    height = int(round((region["north"] - region["south"]) / step_lat)) + 1
    if width < 2 or height < 2:
        raise ValueError(f"{region['name']}: region is smaller than two DEM samples")
    target_lon = region["west"] + np.arange(width, dtype=np.float64) * step_lon
    target_lat = region["north"] - np.arange(height, dtype=np.float64) * step_lat
    # ETOPO's longitude axis may be 0..360 or -180..180. Normalize targets
    # into the same convention before finding their source columns.
    source_lon = np.mod(lon, 360.0)
    target_lon_source = np.mod(target_lon, 360.0)
    lon_order = np.argsort(source_lon)
    sorted_lon = source_lon[lon_order]
    lon_idx_sorted = nearest_indices(sorted_lon, target_lon_source, "longitude")
    col_indices = lon_order[lon_idx_sorted]
    row_indices = nearest_indices(lat, target_lat, "latitude")
    out_dir = OUT_ROOT / region["name"]
    out_dir.mkdir(parents=True, exist_ok=True)
    tiles = []
    stride = TILE_SIZE - 1
    for y0 in range(0, height - 1, stride):
        th = min(TILE_SIZE, height - y0)
        for x0 in range(0, width - 1, stride):
            tw = min(TILE_SIZE, width - x0)
            rows = row_indices[y0:y0 + th]
            cols = col_indices[x0:x0 + tw]
            block = np.empty((th, tw), dtype=np.float32)
            for local_y, source_y in enumerate(rows):
                source_row = np.ma.asarray(zvar[int(source_y), :], dtype=np.float32)
                if np.ma.getmaskarray(source_row).any():
                    raise RuntimeError(f"Masked ETOPO sample in {region['name']} at source row {source_y}")
                block[local_y, :] = np.asarray(source_row.filled(np.nan), dtype=np.float32)[cols]
            payload = encode(block)
            tile_name = f"y{y0 // stride:04d}-x{x0 // stride:04d}.u16"
            tile_path = out_dir / tile_name
            tile_path.write_bytes(payload)
            tiles.append({
                "file": tile_name, "x": x0, "y": y0, "width": tw, "height": th,
                "west": float(target_lon[x0]), "east": float(target_lon[x0 + tw - 1]),
                "north": float(target_lat[y0]), "south": float(target_lat[y0 + th - 1]),
                "bytes": len(payload), "sha256": hashlib.sha256(payload).hexdigest()
            })
    return {
        **region, "resolution": "1 arc-minute", "sample_spacing_degrees": [step_lon, step_lat],
        "dimensions": [width, height], "tile_size": TILE_SIZE, "tile_overlap_samples": 1,
        "encoding": "little-endian uint16; -11000m to +9000m",
        "tiles": tiles
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--regions", type=pathlib.Path, required=True, help="JSON array of named geographic bounding boxes")
    parser.add_argument("--source", type=pathlib.Path, default=DOWNLOAD, help="Downloaded NOAA ETOPO 60s NetCDF file")
    args = parser.parse_args()
    if not args.source.is_file():
        raise SystemExit(f"Missing ETOPO source file: {args.source}; run scripts/build-dem.py first to download it")
    regions = load_regions(args.regions)
    with Dataset(args.source, "r") as ds:
        lat_name = next((n for n in ("lat", "latitude", "y") if n in ds.variables), None)
        lon_name = next((n for n in ("lon", "longitude", "x") if n in ds.variables), None)
        if not lat_name or not lon_name:
            raise RuntimeError("ETOPO NetCDF has no recognizable coordinate axes")
        lat = np.asarray(ds.variables[lat_name][:], dtype=np.float64)
        lon = np.asarray(ds.variables[lon_name][:], dtype=np.float64)
        z_name = next((n for n in ("z", "elevation", "Band1") if n in ds.variables), None)
        if not z_name:
            candidates = [n for n, v in ds.variables.items() if getattr(v, "ndim", 0) == 2]
            if len(candidates) != 1:
                raise RuntimeError(f"Cannot identify elevation grid variable: {candidates}")
            z_name = candidates[0]
        zvar = ds.variables[z_name]
        if tuple(zvar.shape) != (lat.size, lon.size):
            raise RuntimeError(f"Unexpected ETOPO elevation dimensions: {zvar.shape}")
        manifests = [build_region(ds, zvar, lat, lon, region) for region in regions]
    OUT_ROOT.mkdir(parents=True, exist_ok=True)
    manifest = {
        "dataset": "NOAA ETOPO 2022 global relief model",
        "source": SOURCE, "doi": "https://doi.org/10.25921/fd45-gt74",
        "license": "NOAA ETOPO 2022; retain NOAA attribution",
        "resolution": "1 arc-minute source samples",
        "regions": manifests
    }
    (OUT_ROOT / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Built {sum(len(r['tiles']) for r in manifests)} regional DEM tiles across {len(manifests)} region(s)")


if __name__ == "__main__":
    main()
