#!/usr/bin/env python3
"""Download NOAA ETOPO 2022 60-arc-second global relief and build the app's 5' DEM.

The source is a single global NetCDF file. Downloads are resumable and are
promoted into the cache only after the NetCDF structure and grid are validated.
"""
from __future__ import annotations

import http.client
import json
import pathlib
import re
import time
import urllib.error
import urllib.request

import numpy as np
from netCDF4 import Dataset

ROOT = pathlib.Path(__file__).resolve().parents[1]
SOURCE = "https://www.ngdc.noaa.gov/thredds/fileServer/global/ETOPO2022/60s/60s_surface_elev_netcdf/ETOPO_2022_v1_60s_N90W180_surface.nc"
DOWNLOAD = ROOT / ".cache" / "ETOPO_2022_v1_60s_surface.nc"
PARTIAL = DOWNLOAD.with_suffix(".nc.part")
OUTPUT = ROOT / "public" / "data" / "earth-dem-5min.u16"
WIDTH, HEIGHT = 4320, 2160
MIN_ELEVATION, MAX_ELEVATION = -11000.0, 9000.0
CHUNK_SIZE = 1024 * 1024
MAX_ATTEMPTS = 10


def validate_source(path: pathlib.Path) -> tuple[str, str]:
    """Open the file and verify the exact coordinate/grid contract we consume."""
    try:
        with Dataset(path, "r") as ds:
            lat_name = next((n for n in ("lat", "latitude", "y") if n in ds.variables), None)
            lon_name = next((n for n in ("lon", "longitude", "x") if n in ds.variables), None)
            if not lat_name or not lon_name:
                raise RuntimeError("ETOPO NetCDF has no recognizable latitude/longitude coordinates")
            lat_var, lon_var = ds.variables[lat_name], ds.variables[lon_name]
            if lat_var.ndim != 1 or lon_var.ndim != 1:
                raise RuntimeError("ETOPO coordinate axes must be one-dimensional")
            lat = np.asarray(lat_var[:], dtype=np.float64)
            lon = np.asarray(lon_var[:], dtype=np.float64)
            z_name = next((n for n in ("z", "elevation", "Band1") if n in ds.variables), None)
            if not z_name:
                candidates = [n for n, v in ds.variables.items() if getattr(v, "ndim", 0) == 2]
                if len(candidates) != 1:
                    raise RuntimeError(f"Cannot identify elevation grid variable: {candidates}")
                z_name = candidates[0]
            shape = tuple(ds.variables[z_name].shape)
            if shape != (lat.size, lon.size):
                raise RuntimeError(f"Unexpected ETOPO dimensions: {shape}, coordinates {(lat.size, lon.size)}")
            if lat.size < HEIGHT * 5 or lon.size < WIDTH * 5:
                raise RuntimeError(f"ETOPO grid is too small for 5-minute resampling: {shape}")
            if not np.isfinite(lat).all() or not np.isfinite(lon).all():
                raise RuntimeError("ETOPO coordinate axes contain non-finite values")
            lat_step = float(np.median(np.abs(np.diff(lat))))
            lon_step = float(np.median(np.abs(np.diff(lon))))
            if abs(lat_step - 1 / 60) > 0.0002 or abs(lon_step - 1 / 60) > 0.0002:
                raise RuntimeError(f"Expected 1-arc-minute ETOPO grid, got steps lat={lat_step}, lon={lon_step}")
            if np.any(np.diff(lat) == 0) or np.any(np.diff(lon) <= 0):
                raise RuntimeError("ETOPO coordinate axes are duplicated or non-monotonic")
            return lat_name, lon_name
    except Exception as error:
        raise RuntimeError(f"ETOPO download is incomplete or invalid: {error}") from error


def download() -> None:
    DOWNLOAD.parent.mkdir(parents=True, exist_ok=True)
    if DOWNLOAD.exists():
        try:
            validate_source(DOWNLOAD)
            print(f"Using validated ETOPO cache: {DOWNLOAD.stat().st_size:,} bytes")
            return
        except RuntimeError as error:
            print(f"Discarding invalid ETOPO cache: {error}")
            DOWNLOAD.unlink(missing_ok=True)

    for attempt in range(MAX_ATTEMPTS):
        offset = PARTIAL.stat().st_size if PARTIAL.exists() else 0
        headers = {"User-Agent": "LoveOfHumanity-DEM/1.1"}
        if offset:
            headers["Range"] = f"bytes={offset}-"
        request = urllib.request.Request(SOURCE, headers=headers)
        expected_response_bytes = None
        try:
            with urllib.request.urlopen(request, timeout=300) as response:
                status = getattr(response, "status", response.getcode())
                if offset and status == 206:
                    content_range = response.headers.get("Content-Range", "")
                    match = re.fullmatch(r"bytes (\d+)-(\d+)/(\d+|\\*)", content_range)
                    if not match or int(match.group(1)) != offset:
                        raise RuntimeError(f"Invalid resume Content-Range: {content_range!r}")
                    expected_response_bytes = int(match.group(2)) - offset + 1
                    total_bytes = None if match.group(3) == "*" else int(match.group(3))
                    mode = "ab"
                else:
                    # A server that ignores Range must never append a second
                    # full response to the existing partial file.
                    offset = 0
                    mode = "wb"
                    length = response.headers.get("Content-Length")
                    expected_response_bytes = int(length) if length and length.isdigit() else None
                    total_bytes = expected_response_bytes
                received_this_response = 0
                with PARTIAL.open(mode) as output:
                    while True:
                        try:
                            chunk = response.read(CHUNK_SIZE)
                        except http.client.IncompleteRead as error:
                            chunk = error.partial
                            if chunk:
                                output.write(chunk)
                                received_this_response += len(chunk)
                            output.flush()
                            break
                        if not chunk:
                            break
                        output.write(chunk)
                        received_this_response += len(chunk)
                        if received_this_response and received_this_response % (32 * 1024 * 1024) < len(chunk):
                            current = offset + received_this_response
                            suffix = f"/{total_bytes:,}" if total_bytes else ""
                            print(f"ETOPO download: {current:,}{suffix} bytes")
                    output.flush()
                if expected_response_bytes is not None and received_this_response != expected_response_bytes:
                    raise http.client.IncompleteRead(b"", expected_response_bytes - received_this_response)
                if total_bytes is not None and PARTIAL.stat().st_size != total_bytes:
                    raise http.client.IncompleteRead(b"", total_bytes - PARTIAL.stat().st_size)
            validate_source(PARTIAL)
            PARTIAL.replace(DOWNLOAD)
            print(f"Downloaded and validated ETOPO source: {DOWNLOAD.stat().st_size:,} bytes")
            return
        except urllib.error.HTTPError as error:
            if error.code == 416 and PARTIAL.exists():
                # A stale partial may already be complete; only trust it after
                # structural validation, otherwise restart from byte zero.
                try:
                    validate_source(PARTIAL)
                    PARTIAL.replace(DOWNLOAD)
                    return
                except RuntimeError:
                    PARTIAL.unlink(missing_ok=True)
            elif error.code not in (408, 429, 500, 502, 503, 504):
                raise
            reason = f"HTTP {error.code}"
        except (http.client.IncompleteRead, http.client.RemoteDisconnected, TimeoutError, OSError, urllib.error.URLError, RuntimeError) as error:
            reason = str(error)
        if attempt + 1 >= MAX_ATTEMPTS:
            raise RuntimeError(f"ETOPO download failed after {MAX_ATTEMPTS} attempts; resumable partial kept at {PARTIAL}: {reason}")
        delay = min(5 * (2 ** attempt), 120)
        print(f"ETOPO download interrupted ({reason}); keeping {PARTIAL.stat().st_size if PARTIAL.exists() else 0:,} bytes and retrying in {delay}s")
        time.sleep(delay)


def main() -> None:
    download()
    with Dataset(DOWNLOAD, "r") as ds:
        lat_name = next((n for n in ("lat", "latitude", "y") if n in ds.variables), None)
        lon_name = next((n for n in ("lon", "longitude", "x") if n in ds.variables), None)
        if not lat_name or not lon_name:
            raise RuntimeError("ETOPO NetCDF has no recognizable latitude/longitude coordinates")
        lat = np.asarray(ds.variables[lat_name][:], dtype=np.float64)
        lon = np.asarray(ds.variables[lon_name][:], dtype=np.float64)
        z_name = next((n for n in ("z", "elevation", "Band1") if n in ds.variables), None)
        if not z_name:
            candidates = [n for n, v in ds.variables.items() if getattr(v, "ndim", 0) == 2]
            if len(candidates) != 1:
                raise RuntimeError(f"Cannot identify elevation grid variable: {candidates}")
            z_name = candidates[0]
        elevation_var = ds.variables[z_name]
        source_shape = tuple(elevation_var.shape)
        if source_shape != (lat.size, lon.size):
            raise RuntimeError(f"Unexpected ETOPO dimensions: {source_shape}, coordinates {(lat.size, lon.size)}")
        lat_descending = lat[0] > lat[-1]
        wrap_longitude = lon[0] >= 0 and lon[-1] > 180
        split = int(np.searchsorted(lon, 180.0)) if wrap_longitude else 0
        OUTPUT.parent.mkdir(parents=True, exist_ok=True)
        partial_output = OUTPUT.with_suffix(".u16.part")
        with partial_output.open("wb") as output:
            for out_y in range(HEIGHT):
                row_start = out_y * 5 if lat_descending else lat.size - (out_y + 1) * 5
                stripe = np.ma.asarray(elevation_var[row_start:row_start + 5, :], dtype=np.float32)
                if np.ma.getmaskarray(stripe).any():
                    raise RuntimeError(f"ETOPO source contains masked cells in output row {out_y}")
                stripe = np.asarray(stripe.filled(np.nan), dtype=np.float32)
                if not np.isfinite(stripe).all():
                    raise RuntimeError(f"ETOPO source contains non-finite cells in output row {out_y}")
                if wrap_longitude:
                    stripe = np.concatenate((stripe[:, split:], stripe[:, :split]), axis=1)
                if stripe.shape[1] < WIDTH * 5:
                    raise RuntimeError("ETOPO longitude coverage is incomplete after normalization")
                reduced_row = stripe[:, :WIDTH * 5].reshape(5, WIDTH, 5).mean(axis=(0, 2), dtype=np.float32)
                encoded_row = np.rint((np.clip(reduced_row, MIN_ELEVATION, MAX_ELEVATION) - MIN_ELEVATION)
                                      / (MAX_ELEVATION - MIN_ELEVATION) * 65535.0).astype("<u2")
                output.write(encoded_row.tobytes())
                if (out_y + 1) % 360 == 0:
                    print(f"Resampled DEM rows: {out_y + 1:,}/{HEIGHT:,}")
    expected_bytes = WIDTH * HEIGHT * 2
    if partial_output.stat().st_size != expected_bytes:
        partial_output.unlink(missing_ok=True)
        raise RuntimeError("Encoded DEM has an unexpected byte length")
    partial_output.replace(OUTPUT)
    manifest_path = ROOT / "public" / "data" / "map" / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8")) if manifest_path.exists() else {}
    manifest["dem"] = {
        "dataset": "NOAA ETOPO 2022 global relief model",
        "resolution": "5 arc-minute resampled from 60 arc-second",
        "source": SOURCE,
        "doi": "https://doi.org/10.25921/fd45-gt74",
        "license": "Free to use and redistribute; NOAA source attribution retained",
        "encoding": "little-endian uint16; -11000m to +9000m",
        "dimensions": [WIDTH, HEIGHT],
        "bytes": OUTPUT.stat().st_size
    }
    manifest_path.parent.mkdir(parents=True, exist_ok=True)
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Built real DEM: {OUTPUT} ({OUTPUT.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
