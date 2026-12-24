# Real Earth elevation data

## Selected source

The current builder uses NOAA NCEI **ETOPO 2022 Ice Surface**, a global topography and bathymetry model. It downloads the official 60-arc-second NetCDF product. The runtime global base is resampled to 5 arc-minutes (4320 × 2160 samples), yielding 18,662,400 bytes (about 17.8 MiB). This compact global layer is the fallback at every zoom level.

Official source and provenance:
- NOAA NCEI ETOPO Global Relief Model: https://www.ncei.noaa.gov/products/etopo-global-relief-model
- Dataset metadata: https://www.ncei.noaa.gov/access/metadata/landing-page/bin/iso?id=gov.noaa.ngdc.mgg.dem%3Aetopo_2022
- DOI: https://doi.org/10.25921/fd45-gt74
- Retain NOAA ETOPO attribution in distributed builds and verify the current product terms before redistribution.

## Global base encoding

File: `public/data/earth-dem-5min.u16`.

- Dimensions: 4320 × 2160; equirectangular; longitude -180°..180°, latitude +90°..-90°.
- One little-endian unsigned 16-bit sample per grid cell.
- Decode meters as `sample / 65535 * 20000 - 11000`.
- The builder averages each 5 × 5 block of the 60-arc-second source. It reads five source rows at a time rather than materializing the entire global elevation array.
- The global texture is a deliberately small overview, not a high-zoom source. Its nominal sample spacing is 5 arc-minutes.

## Optional regional high-resolution packs

Regional packs are generated only for explicitly selected bounding boxes. Nothing is downloaded by the app at runtime, and no large global high-resolution raster is bundled by default.

Create a JSON file containing one or more non-antimeridian-crossing regions:

```json
[
  { "name": "alps", "west": 5.0, "south": 43.0, "east": 12.0, "north": 48.0 }
]
```

Build after `scripts/build-dem.py` has downloaded the NOAA source:

```bash
python scripts/build-dem-regions.py --regions regions.json
```

The example configuration is `scripts/dem-regions.example.json`. It is illustrative only and is not part of the default build. A region crossing ±180° must be split into two regions.

Pack layout:
- `public/data/dem-regions/manifest.json`
- `public/data/dem-regions/<region>/y####-x####.u16`

Tiles are at the source 1-arc-minute sample spacing, 256 × 256 maximum, with a one-sample shared border. Tile payloads are little-endian uint16, quantized to -11000..9000 m. The manifest records bounds, dimensions, tile offsets, exact byte lengths, and SHA-256 checksums. Shared borders are duplicated so adjacent tiles can be stitched without cracks.

The regional builder reads one source row at a time for each tile row and extracts only selected columns. It does not allocate a full regional raster or the full global source in RAM. Region bounds need not align to the source grid. The builder selects source sample centers inside the requested bounds and records the actual sample bounds in the manifest, avoiding silent coordinate shifts.

**Runtime behavior:** when an optional regional manifest is present, close zoom selects the pack containing the current spherical focus, loads its tiles in bounded batches, verifies tile lengths and SHA-256 checksums, verifies shared borders while stitching, and uploads one region texture within the GPU size budget. The shader samples regional elevations inside the pack and feathers the boundary into the global 5' texture. If no pack is installed or loading fails, the global texture remains active. No regional pack is bundled by default; GPU seam and camera testing remain required.

## Validation

Run:

```bash
python scripts/validate-map-data.py
```

When a regional pack exists, validation checks its manifest, region and tile bounds, dimensions, byte counts, file presence, and SHA-256 digest. With no regional pack configured, the validator reports that the global base remains the fallback.
