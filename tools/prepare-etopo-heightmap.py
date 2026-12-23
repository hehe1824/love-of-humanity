#!/usr/bin/env python3
"""Prepare NOAA ETOPO 2022 as a GPU-friendly 16-bit RG height/mask texture."""
from __future__ import annotations

import argparse
import json
import os
import urllib.error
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
                    print(f"Downloaded {copied / total:.1%}", end="\\r", flush=True)
        if not valid_source(temporary):
            raise RuntimeError(
                "NOAA ETOPO download is incomplete or is not a readable global GeoTIFF."
            )
        temporary.replace(path)
    except Exception:
        temporary.unlink(missing_ok=True)
        raise

