#!/usr/bin/env python3
"""Encode a 4320x2160 ETOPO resample as the app's compact uint16 DEM texture."""
from __future__ import annotations
import argparse
from pathlib import Path
import numpy as np
import rasterio

WIDTH, HEIGHT = 4320, 2160
MIN_ELEVATION, MAX_ELEVATION = -11000.0, 9000.0

def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("input", type=Path, help="4320x2160 north-up ETOPO GeoTIFF in EPSG:4326")
    parser.add_argument("output", type=Path, nargs="?", default=Path("public/data/earth-dem-5min.u16"))
    args = parser.parse_args()

    with rasterio.open(args.input) as src:
        if (src.width, src.height) != (WIDTH, HEIGHT):
            raise SystemExit(f"Expected {WIDTH}x{HEIGHT}; got {src.width}x{src.height}")
        if src.crs is None or src.crs.to_epsg() != 4326:
            raise SystemExit(f"Expected EPSG:4326; got {src.crs}")
        if abs(src.bounds.left + 180) > 1e-5 or abs(src.bounds.right - 180) > 1e-5:
            raise SystemExit(f"Unexpected longitude bounds: {src.bounds}")
        if abs(src.bounds.top - 90) > 1e-5 or abs(src.bounds.bottom + 90) > 1e-5:
            raise SystemExit(f"Unexpected latitude bounds: {src.bounds}")
        elevation = src.read(1, masked=True).astype(np.float32).filled(np.nan)

    if not np.isfinite(elevation).all():
        raise SystemExit("Input contains NoData/NaN cells; repair or fill them before encoding.")
    elevation = np.clip(elevation, MIN_ELEVATION, MAX_ELEVATION)
    encoded = np.rint((elevation - MIN_ELEVATION) / (MAX_ELEVATION - MIN_ELEVATION) * 65535.0)
    encoded = encoded.astype("<u2")

    args.output.parent.mkdir(parents=True, exist_ok=True)
    encoded.tofile(args.output)
    expected = WIDTH * HEIGHT * 2
    actual = args.output.stat().st_size
    if actual != expected:
        raise SystemExit(f"Output size mismatch: {actual} != {expected}")
    print(f"Wrote {args.output} ({actual:,} bytes, {WIDTH}x{HEIGHT}, little-endian uint16)")

if __name__ == "__main__":
    main()
