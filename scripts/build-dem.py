#!/usr/bin/env python3
"""Download NOAA ETOPO 2022 60-arc-second global relief and build the app's 5' DEM.

The source is a single global NetCDF file. Only one sample per 5x5 source
window is averaged into the 4320x2160 runtime texture (about 17.8 MiB).
"""
from __future__ import annotations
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
        elevation = np.asarray(ds.variables[z_name][:], dtype=np.float32)
    if elevation.shape == (lon.size, lat.size) and elevation.shape != (lat.size, lon.size):
        elevation = elevation.T
    if elevation.shape != (lat.size, lon.size):
        raise RuntimeError(f"Unexpected ETOPO dimensions: {elevation.shape}, coordinates {(lat.size, lon.size)}")
    if lat[0] < lat[-1]:
        elevation = elevation[::-1, :]
        lat = lat[::-1]
    if lon[0] > lon[-1]:
        elevation = elevation[:, ::-1]
        lon = lon[::-1]
    if lon[0] >= 0 and lon[-1] > 180:
        split = int(np.searchsorted(lon, 180.0))
        elevation = np.concatenate((elevation[:, split:], elevation[:, :split]), axis=1)
        lon = np.concatenate((lon[split:] - 360.0, lon[:split]))
    if elevation.shape[0] < HEIGHT * 5 or elevation.shape[1] < WIDTH * 5:
        raise RuntimeError(f"ETOPO grid is too small for 5-minute resampling: {elevation.shape}")
    # Trim the coordinate-edge sample, then area-average each 5x5 source block.
    source = elevation[:HEIGHT * 5, :WIDTH * 5]
    if not np.isfinite(source).all():
        raise RuntimeError("ETOPO source contains non-finite cells")
    reduced = source.reshape(HEIGHT, 5, WIDTH, 5).mean(axis=(1, 3), dtype=np.float32)
    encoded = np.rint((np.clip(reduced, MIN_ELEVATION, MAX_ELEVATION) - MIN_ELEVATION)
                      / (MAX_ELEVATION - MIN_ELEVATION) * 65535.0).astype("<u2")
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    encoded.tofile(OUTPUT)
    if OUTPUT.stat().st_size != WIDTH * HEIGHT * 2:
        raise RuntimeError("Encoded DEM has an unexpected byte length")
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
