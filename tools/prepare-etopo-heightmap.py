#!/usr/bin/env python3
"""Prepare NOAA ETOPO 2022 as a GPU-friendly 16-bit RG height/mask texture."""
from __future__ import annotations

import argparse
import json
import os
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import rasterio
from rasterio.transform import from_bounds
from rasterio.warp import Resampling, reproject


SOURCE_URL = (
    "https://www.ngdc.noaa.gov/mgg/global/relief/ETOPO2022/data/60s/"
    "60s_surface_elev_gtif/ETOPO_2022_v1_60s_N90W180_surface.tif"
)
SOURCE_NAME = "ETOPO_2022_v1_60s_N90W180_surface.tif"
MIN_ELEVATION = -11000.0
MAX_ELEVATION = 9000.0


def valid_source(path: Path) -> bool:
    try:
        if not path.is_file() or path.stat().st_size < 100_000_000:
            return False
        with rasterio.open(path) as dataset:
            return (
                dataset.count >= 1
                and dataset.width > 1000
                and dataset.height > 500
                and dataset.crs is not None
            )
    except (OSError, rasterio.errors.RasterioError):
        return False


def download_source(path: Path) -> None:
    if valid_source(path):
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(path.suffix + ".part")
    temporary.unlink(missing_ok=True)
    request = urllib.request.Request(
        SOURCE_URL, headers={"User-Agent": "LoveOfHumanity/terrain-builder"}
    )
    try:
        with urllib.request.urlopen(request, timeout=120) as response, temporary.open("wb") as output:
            total = int(response.headers.get("Content-Length", "0"))
            copied = 0
            while chunk := response.read(1024 * 1024):
                output.write(chunk)
                copied += len(chunk)
                if total:
                    print(f"Downloaded {copied / total:.1%}", end="\r", flush=True)
        if not valid_source(temporary):
            raise RuntimeError(
                "NOAA ETOPO download is incomplete or is not a readable global GeoTIFF."
            )
        temporary.replace(path)
    except Exception:
        temporary.unlink(missing_ok=True)
        raise


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", type=Path, default=None, help="Use an existing NOAA ETOPO GeoTIFF.")
    parser.add_argument("--output", type=Path, default=Path("public/terrain/etopo-height-u16.bin"))
    parser.add_argument("--width", type=int, default=4096)
    parser.add_argument("--height", type=int, default=2048)
    parser.add_argument("--cache-dir", type=Path, default=Path(".cache/geodata"))
    args = parser.parse_args()

    if args.width < 512 or args.height < 256 or args.width % 2 or args.height % 2:
        raise ValueError("Texture dimensions must be even and at least 512 x 256.")

    source_path = args.input or (args.cache_dir / SOURCE_NAME)
    if not valid_source(source_path):
        print("Downloading official NOAA ETOPO 2022 60-arc-second global relief (~444 MB).")
        download_source(source_path)

    args.output.parent.mkdir(parents=True, exist_ok=True)
    with rasterio.open(source_path) as source:
        source_crs = source.crs or "EPSG:4326"
        source_nodata = source.nodata
        destination = np.full((args.height, args.width), -99999.0, dtype=np.float32)
        destination_transform = from_bounds(-180, -90, 180, 90, args.width, args.height)
        reproject(
            source=rasterio.band(source, 1),
            destination=destination,
            src_transform=source.transform,
            src_crs=source_crs,
            src_nodata=source_nodata,
            dst_transform=destination_transform,
            dst_crs="EPSG:4326",
            dst_nodata=-99999.0,
            resampling=Resampling.cubic,
            num_threads=max(1, os.cpu_count() or 1),
        )

    valid = np.isfinite(destination) & (destination > -50000.0)
    normalized = np.clip(
        (destination - MIN_ELEVATION) / (MAX_ELEVATION - MIN_ELEVATION), 0.0, 1.0
    )
    height_code = np.rint(normalized * 65535.0).astype("<u2")
    mask_code = np.where(valid, 65535, 0).astype("<u2")

    # WebGL DataTexture starts at v=0; reverse north-first raster rows so v=1 is north.
    interleaved = np.empty((args.height, args.width, 2), dtype="<u2")
    interleaved[..., 0] = height_code[::-1, :]
    interleaved[..., 1] = mask_code[::-1, :]

    expected_bytes = args.width * args.height * 2 * 2
    temporary_output = args.output.with_suffix(args.output.suffix + ".part")
    try:
        interleaved.tofile(temporary_output)
        if temporary_output.stat().st_size != expected_bytes:
            raise RuntimeError("Generated height texture has an invalid byte length.")
        temporary_output.replace(args.output)
    except Exception:
        temporary_output.unlink(missing_ok=True)
        raise

    metadata = {
        "source": "NOAA NCEI ETOPO 2022",
        "doi": "10.25921/fd45-gt74",
        "sourceUrl": SOURCE_URL,
        "sourceResolution": "60 arc-seconds",
        "sourceVerticalReference": "EGM2008",
        "width": args.width,
        "height": args.height,
        "format": "RG UInt16 little-endian raw",
        "byteLength": expected_bytes,
        "channels": {
            "r": "elevation normalized from -11000m to +9000m",
            "g": "valid-data mask: 0=no-data, 65535=valid"
        },
        "extent": {"west": -180, "south": -90, "east": 180, "north": 90},
        "resampling": "cubic",
        "generatedUtc": datetime.now(timezone.utc).isoformat()
    }
    metadata_path = args.output.with_suffix(".json")
    metadata_temp = metadata_path.with_suffix(metadata_path.suffix + ".part")
    metadata_temp.write_text(
        json.dumps(metadata, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    metadata_temp.replace(metadata_path)
    print(f"Created {args.output} ({expected_bytes:,} bytes)")
    print(f"Created {metadata_path}")


if __name__ == "__main__":
    main()
