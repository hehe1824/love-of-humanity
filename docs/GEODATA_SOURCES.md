# Geographic data, terrain and offline search

## Product data decision

Love of Humanity is a lightweight offline relief globe, not an offline satellite-imagery archive or a GIS workstation. The base installation uses a compact global elevation model and generalized vector context. Do not bundle a global 10 m satellite mosaic, full-resolution global OSM, or multi-gigabyte hydrography grids.

The globe remains spherical at every zoom level. Zoom is implemented by camera/globe scaling; there is no sphere-to-flat projection morph in the product interaction.

## Measured global elevation and bathymetry

- Dataset: NOAA NCEI ETOPO 2022 global relief model, 60-arc-second NetCDF source.
- Source and metadata: https://www.ncei.noaa.gov/products/etopo-global-relief-model
- DOI: https://doi.org/10.25921/fd45-gt74
- Coverage: global land elevation and ocean bathymetry.
- The build script averages each 5 × 5 block of source samples into a 5-arc-minute global base.
- Runtime file: `public/data/earth-dem-5min.u16`.
- Dimensions: 4320 × 2160, little-endian uint16, 18,662,400 bytes (about 17.8 MiB).
- Decode: `sample / 65535 * 20000 - 11000` metres.
- The shader derives relief normals from neighboring height samples and creates restrained contour bands from the same height source.
- This is a compact global overview, not a high-zoom or survey-grade DEM.

The build-time source is downloaded by `scripts/build-dem.py`; the generated global texture is included in the Windows package. The validator checks its dimensions, exact byte count, and SHA-256 metadata. Retain NOAA attribution and verify the current product terms before redistribution.

If the measured texture cannot load and no regional pack is active, the renderer shows a neutral globe without synthetic relief or contour lines. It never substitutes random noise for geographic data.

## Optional regional elevation packs

- Builder: `scripts/build-dem-regions.py`.
- Source: the same NOAA ETOPO 2022 60-arc-second grid.
- Resolution: 1 arc-minute source samples.
- Tile size: up to 256 × 256 samples with a one-sample shared border.
- Encoding: little-endian uint16 over -11,000 m to +9,000 m.
- Manifest records source bounds, sample bounds, dimensions, tile offsets, byte lengths and SHA-256 checksums.
- Region bounds are explicit; antimeridian-crossing regions must be split.

Optional regional packs are supported by the runtime loader: at close zoom it selects the region containing the current spherical focus, reads tiles in bounded batches, verifies byte counts and SHA-256, checks shared sample edges, stitches the region into a GPU-bounded DataTexture, and samples it in the terrain shader. A feathered edge blends back to the global 5-arc-minute texture. No regional pack is bundled by default, and there is not yet a pack installer/manager. Real GPU, seam and camera tests remain required.

## Global vector context

Source: Natural Earth Vector v5.1.2, public-domain geographic data. Preparation script: `scripts/build-map-data.py`.

Generated layers under `public/data/map/layers/`:

- `water.geojson`: lake polygons and major river centerlines in one blue water layer. Small waterways are intentionally omitted from the global base.
- `coastlines.geojson`: separate coastline linework.
- `boundaries.geojson`: generalized administrative boundaries.
- `roads.geojson`: selected major road classes only.
- `railways.geojson`: generalized railway context.
- `settlements.geojson`: populated-place points for map context.

Ocean color is derived from the measured bathymetry in the globe shader. The same water-layer toggle controls ocean fill, lake polygons and major river centerlines; coastlines remain a separate layer. Natural Earth is generalized and is not a street-navigation, cadastral or survey-grade dataset.

The renderer fetches dense global vector layers only when their zoom threshold is reached and the layer is enabled. This is zoom-triggered global-file loading, not yet geographic viewport tiling.

## Offline place search

Source: GeoNames, https://www.geonames.org/, licensed under CC BY 4.0 with attribution.

- The build process filters and enriches the source data with selected multilingual aliases.
- The generated gazetteer is partitioned into 256 deterministic gzip shards using a stable initial/token hash.
- Search loads only the shard corresponding to the query's first character/token and retains at most eight shards in an LRU cache.
- The app does not request a remote geocoding service at runtime.
- The build manifest records source count, shard count, compressed byte totals and per-shard checksums; CI validates shard routing and record integrity.

The exact packaged index size must be reported by CI and reviewed against the lightweight offline-data budget.

## Runtime and offline policy

- No public tile server, online geocoder or satellite imagery service is required at runtime.
- Generated DEM, vector and GeoNames assets are local package resources.
- CI validates data provenance, checksums, geometry coordinate ranges and regional tile seams before packaging.
- Missing optional regional packs must leave the global globe usable.
- Do not silently replace missing measured elevation with synthetic terrain while claiming it is real.

## Remaining geographic work

1. Add a user-facing regional pack installer/manager and bounded cache policy; the runtime loader currently supports one active region texture with global fallback.
2. Add geographic vector tiles or viewport clipping; current dense overlays are global files loaded by zoom threshold.
3. Validate DEM UV orientation, normal direction, bathymetry color and contours against known locations.
4. Validate poles, antimeridian seams, coastline alignment, label collisions and close-zoom stability.
5. Measure packaged size, startup time, CPU/GPU use and memory on ordinary Windows integrated graphics.
6. Only add a regional OSM detail pack if a concrete user need justifies its size and ODbL obligations.
