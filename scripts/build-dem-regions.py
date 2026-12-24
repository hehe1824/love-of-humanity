#!/usr/bin/env python3
"""Build opt-in offline regional DEM tiles from NOAA ETOPO 2022 60s data.

The global 5' texture remains the fallback. Region bounds are geographic
selection bounds, not grid-alignment requirements: output coordinates snap
inward to actual source sample centers. Tiles share one sample at each seam.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import pathlib
import re

import numpy as np
from netCDF4 import Dataset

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


def encode(values: np.ndarray) -> bytes:
    if not np.isfinite(values).all():
        raise RuntimeError("ETOPO region contains masked or non-finite elevation samples")
    return np.rint((np.clip(values, MIN_ELEVATION, MAX_ELEVATION) - MIN_ELEVATION)
                   / (MAX_ELEVATION - MIN_ELEVATION) * 65535.0).astype("<u2").tobytes()


def select_region_grid(lat: np.ndarray, lon: np.ndarray, region: dict):
    """Return source row/column indices ordered north-to-south, west-to-east."""
    if lat.ndim != 1 or lon.ndim != 1 or lat.size < 2 or lon.size < 2:
        raise ValueError("ETOPO latitude/longitude axes must be one-dimensional grids")
    lat_step = float(np.median(np.abs(np.diff(lat))))
    lon_step = float(np.median(np.abs(np.diff(lon))))
    if abs(lat_step - 1 / 60) > 0.0002 or abs(lon_step - 1 / 60) > 0.0002:
        raise RuntimeError(f"Regional tiles require 1-arc-minute source data; got {lat_step}, {lon_step}")
    if np.any(np.diff(lat) == 0) or np.any(np.diff(lon) == 0):
        raise RuntimeError("ETOPO coordinate axes contain duplicate samples")
    lat_idx = np.flatnonzero((lat >= region["south"] - 1e-9) & (lat <= region["north"] + 1e-9))
    lat_idx = lat_idx[np.argsort(lat[lat_idx])[::-1]]
    # Keep the normalized full source axis separate from the selected
    # coordinates. lon_idx always refers to the original NetCDF columns;
    # indexing an already-filtered array with it corrupts the selection.
    # Preserve source precision when the axis is already in the canonical
    # range; normalize only 0..360 (or otherwise wrapped) source axes.
    normalized_lon = np.where(
        (lon >= -180.0) & (lon <= 180.0),
        lon,
        (lon + 180.0) % 360.0 - 180.0,
    )
    lon_idx = np.flatnonzero((normalized_lon >= region["west"] - 1e-9) &
                             (normalized_lon <= region["east"] + 1e-9))
    # Sort in the conventional -180..180 frame. This handles both NOAA
    # -180..180 and 0..360 source axes, including regions around Greenwich.
    lon_idx = lon_idx[np.argsort(normalized_lon[lon_idx])]
    selected_lon = normalized_lon[lon_idx]
    if lat_idx.size < 2 or lon_idx.size < 2:
        raise ValueError(f"{region['name']}: bounds contain fewer than two source samples on an axis")
    selected_lat = lat[lat_idx]
    if np.any(np.diff(selected_lat) >= 0) or np.any(np.diff(selected_lon) <= 0):
        raise RuntimeError(f"{region['name']}: selected source coordinates are not monotonic")
    return lat_idx, lon_idx, selected_lat, selected_lon, lat_step, lon_step


def build_region(ds: Dataset, zvar, lat: np.ndarray, lon: np.ndarray, region: dict) -> dict:
    row_indices, col_indices, target_lat, target_lon, step_lat, step_lon = select_region_grid(lat, lon, region)
    height, width = int(row_indices.size), int(col_indices.size)
    if width > 8192 or height > 8192 or width * height > 16_777_216:
        raise ValueError(f"{region['name']}: region exceeds the runtime GPU texture budget")
    out_dir = OUT_ROOT / region["name"]
    out_dir.mkdir(parents=True, exist_ok=True)
    stride = TILE_SIZE - 1
    x_starts = list(range(0, width - 1, stride))
    y_starts = list(range(0, height - 1, stride))
    tiles = []

    # Process one tile-row band at a time. Each source row is read only once
    # per band, then split into all x tiles; this avoids rereading a full
    # 21,600-column global row for every tile across a wide region.
    for tile_y, y0 in enumerate(y_starts):
        tile_height = min(TILE_SIZE, height - y0)
        tile_blocks = [np.empty((tile_height, min(TILE_SIZE, width - x0)), dtype=np.float32)
                       for x0 in x_starts]
        for local_y in range(tile_height):
            source_y = int(row_indices[y0 + local_y])
            source_row = np.ma.asarray(zvar[source_y, :], dtype=np.float32)
            selected_row = np.asarray(source_row.filled(np.nan), dtype=np.float32)[col_indices]
            if not np.isfinite(selected_row).all():
                raise RuntimeError(f"Masked/non-finite ETOPO sample in {region['name']} at source row {source_y}")
            for block, x0 in zip(tile_blocks, x_starts):
                block[local_y, :] = selected_row[x0:x0 + block.shape[1]]
        for tile_x, (x0, block) in enumerate(zip(x_starts, tile_blocks)):
            payload = encode(block)
            tile_name = f"y{tile_y:04d}-x{tile_x:04d}.u16"
            (out_dir / tile_name).write_bytes(payload)
            tiles.append({
                "file": tile_name, "x": x0, "y": y0,
                "width": int(block.shape[1]), "height": int(block.shape[0]),
                "west": float(target_lon[x0]), "east": float(target_lon[x0 + block.shape[1] - 1]),
                "north": float(target_lat[y0]), "south": float(target_lat[y0 + block.shape[0] - 1]),
                "bytes": len(payload), "sha256": hashlib.sha256(payload).hexdigest()
            })
    return {
        **region,
        "sample_bounds": {
            "west": float(target_lon[0]), "east": float(target_lon[-1]),
            "south": float(target_lat[-1]), "north": float(target_lat[0])
        },
        "resolution": "1 arc-minute",
        "sample_spacing_degrees": [step_lon, step_lat],
        "dimensions": [width, height],
        "tile_size": TILE_SIZE,
        "tile_overlap_samples": 1,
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
            raise RuntimeError(f"Unexpected ETOPO dimensions: {zvar.shape}, coordinates {(lat.size, lon.size)}")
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
