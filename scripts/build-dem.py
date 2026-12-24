#!/usr/bin/env python3
"""Download NOAA ETOPO 2022 60-arc-second global relief and build the app's 5' DEM.

The source is a single global NetCDF file. Only one sample per 5x5 source
window is averaged into the 4320x2160 runtime texture (about 17.8 MiB).
"""
from __future__ import annotations
import hashlib
import json
import pathlib
import time
import urllib.error
import urllib.request
import numpy as np
from netCDF4 import Dataset

ROOT = pathlib.Path(__file__).resolve().parents[1]
SOURCE = "https://www.ngdc.noaa.gov/thredds/fileServer/global/ETOPO2022/60s/60s_surface_elev_netcdf/ETOPO_2022_v1_60s_N90W180_surface.nc"
DOWNLOAD = ROOT / ".cache" / "ETOPO_2022_v1_60s_surface.nc"
OUTPUT = ROOT / "public" / "data" / "earth-dem-5min.u16"
WIDTH, HEIGHT = 4320, 2160
MIN_ELEVATION, MAX_ELEVATION = -11000.0, 9000.0

def download() -> None:
    DOWNLOAD.parent.mkdir(parents=True, exist_ok=True)
    if DOWNLOAD.exists() and DOWNLOAD.stat().st_size > 100_000_000:
        return
    partial = DOWNLOAD.with_suffix(".nc.part")
    request = urllib.request.Request(SOURCE, headers={"User-Agent": "LoveOfHumanity-DEM/1.0"})
    try:
        for attempt in range(8):
            try:
                with urllib.request.urlopen(request, timeout=300) as response, partial.open("wb") as out:
                    total = int(response.headers.get("Content-Length", "0"))
                    received = 0
                    while True:
                        chunk = response.read(1024 * 1024)
                        if not chunk:
                            break
                        out.write(chunk)
                        received += len(chunk)
                        if total and received % (32 * 1024 * 1024) < len(chunk):
                            print(f"ETOPO download: {received:,}/{total:,} bytes")
                break
            except urllib.error.HTTPError as error:
                if error.code not in (429, 500, 502, 503, 504) or attempt == 7:
                    raise
                delay = min(15 * (2 ** attempt), 180)
                print(f"ETOPO server returned HTTP {error.code}; retrying in {delay}s")
                time.sleep(delay)
        if partial.stat().st_size < 100_000_000:
            raise RuntimeError("ETOPO source download is unexpectedly small")
        partial.replace(DOWNLOAD)
    except Exception:
        partial.unlink(missing_ok=True)
        raise

def cached_dem_is_complete() -> bool:
    expected_bytes = WIDTH * HEIGHT * 2
    manifest_path = ROOT / "public" / "data" / "map" / "manifest.json"
    try:
        if not OUTPUT.is_file() or OUTPUT.stat().st_size != expected_bytes:
            return False
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        metadata = manifest.get("dem", {})
        return (metadata.get("dataset") == "NOAA ETOPO 2022 global relief model"
                and metadata.get("dimensions") == [WIDTH, HEIGHT]
                and metadata.get("bytes") == expected_bytes
                and metadata.get("sha256") == hashlib.sha256(OUTPUT.read_bytes()).hexdigest())
    except (OSError, ValueError, TypeError):
        return False


def main() -> None:
    if cached_dem_is_complete():
        print("Global 5-minute DEM cache is complete; skipping resampling")
        return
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
        if len(source_shape) != 2:
            raise RuntimeError(f"Elevation variable must be 2D, got {source_shape}")
        if source_shape == (lon.size, lat.size) and source_shape != (lat.size, lon.size):
            raise RuntimeError("ETOPO elevation dimensions are transposed; refusing ambiguous implicit transpose")
        if source_shape != (lat.size, lon.size):
            raise RuntimeError(f"Unexpected ETOPO dimensions: {source_shape}, coordinates {(lat.size, lon.size)}")
        if lat.size < HEIGHT * 5 or lon.size < WIDTH * 5:
            raise RuntimeError(f"ETOPO grid is too small for 5-minute resampling: {source_shape}")
        lat_step = float(np.median(np.abs(np.diff(lat))))
        lon_step = float(np.median(np.abs(np.diff(lon))))
        if abs(lat_step - 1.0 / 60.0) > 0.0002 or abs(lon_step - 1.0 / 60.0) > 0.0002:
            raise RuntimeError(f"Expected 1-arc-minute ETOPO grid, got steps lat={lat_step}, lon={lon_step}")
        lat_descending = lat[0] > lat[-1]
        lon_ascending = lon[0] < lon[-1]
        if not lon_ascending:
            raise RuntimeError("ETOPO longitude axis must be monotonic")
        wrap_longitude = lon[0] >= 0 and lon[-1] > 180
        split = int(np.searchsorted(lon, 180.0)) if wrap_longitude else 0
        OUTPUT.parent.mkdir(parents=True, exist_ok=True)
        partial_output = OUTPUT.with_suffix(".u16.part")
        # Stream each reduced output row directly to disk. This avoids both
        # the ~37 MB float32 output raster and a second full encoded copy.
        with partial_output.open("wb") as output:
            for out_y in range(HEIGHT):
              if lat_descending:
                  row_start = out_y * 5
              else:
                  row_start = lat.size - (out_y + 1) * 5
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
        "bytes": OUTPUT.stat().st_size,
        "sha256": hashlib.sha256(OUTPUT.read_bytes()).hexdigest()
    }
    manifest_path.parent.mkdir(parents=True, exist_ok=True)
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Built real DEM: {OUTPUT} ({OUTPUT.stat().st_size:,} bytes)")

if __name__ == "__main__":
    main()
