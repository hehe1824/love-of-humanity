# Geographic data, terrain and map engine

## Data sources and licenses

### Measured global elevation and bathymetry

- Dataset: NOAA NCEI ETOPO 2022, 60 arc-second global ice-surface elevation.
- Official GeoTIFF: https://www.ngdc.noaa.gov/mgg/global/relief/ETOPO2022/data/60s/60s_surface_elev_gtif/ETOPO_2022_v1_60s_N90W180_surface.tif
- DOI: https://doi.org/10.25921/fd45-gt74
- Coverage: global longitude/latitude grid; land elevation and ocean bathymetry.
- Vertical reference: EGM2008.
- Usage: free for private, academic and commercial use; not for navigation. Cite NOAA NCEI.
- Official guide: https://www.ngdc.noaa.gov/mgg/global/relief/ETOPO2022/docs/1.2%20ETOPO%202022%20User%20Guide.pdf

The build-time preparation script resamples the 60-arc-second source to a 4096×2048 RG UInt16 raw texture (32 MiB). The red channel encodes -11,000 m to +9,000 m; the green channel preserves a valid-data mask. The output is a visualization texture, not an analytical DEM. The source GeoTIFF is approximately 444 MB and is not checked into Git. Run `tools/prepare-etopo-heightmap.ps1` on a machine with GDAL to create the runtime asset at `public/terrain/etopo-height-u16.bin`. The Windows CI pipeline generates this texture before Vite/Tauri packaging and now verifies that the exact-sized binary and metadata are present in `dist/`; missing or truncated data fails CI before installer creation. Local builds must run the preparation script before `npm run build` to include measured elevation. If the texture cannot load at runtime, the globe deliberately uses a neutral surface with no contour lines; procedural noise is never represented as real terrain.

### Global vector topology

- Package: `world-atlas@2.0.2`, derived from Natural Earth.
- Low/medium detail: `countries-50m.json` for the normal globe.
- High detail: `countries-10m.json` loaded lazily after close zoom.
- Topology: country polygon mesh boundaries; source coordinates are geographic longitude/latitude.
- Natural Earth data is public domain; world-atlas package is ISC.
- Natural Earth downloads: https://www.naturalearthdata.com/downloads/

Natural Earth 1:10m also provides coastlines, land polygons, lakes, rivers, admin-0 boundaries, admin-1 states/provinces and populated places. The build-time `tools/prepare-natural-earth-layers.py` pipeline downloads and packages 1:10m coastline, admin-0 boundaries, admin-1 boundaries, rivers, lakes and populated places as gzip GeoJSON under `public/geodata/`. The app decompresses these local assets and renders them as projection-aware Three.js layers. The 1:10m data is generated into the public asset directory during the Windows CI build and is therefore included in that build when preparation succeeds; it is not checked into Git. The 1:10m data is not a cadastral or survey-grade product. 10m administrative data contains de facto boundary representations and may include disputed or worldview-dependent lines; the app must expose provenance and must not label contested borders as universally agreed.

Useful official data catalogues:
- 10m physical vectors: https://www.naturalearthdata.com/downloads/10m-physical-vectors/
- 10m cultural vectors: https://www.naturalearthdata.com/downloads/10m-cultural-vectors/
- Coastline details: https://www.naturalearthdata.com/downloads/10m-physical-vectors/10m-coastline/
- Admin-1 states/provinces: https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-admin-1-states-provinces/

### Projection engine

`src/map-engine.ts` centralizes forward/inverse projection, hit testing, geodesic distance, great-circle interpolation and graticule generation. Supported flat projections:
- Natural Earth 1: general-purpose global world map.
- Equal Earth: equal-area thematic map.
- Equirectangular: direct longitude/latitude reference.
- Mercator: conformal cylindrical view; latitude is clamped near the poles.

The globe's sphere vertices and country boundary vertices currently carry projected map coordinates for an experimental flat-map morph. This is a prototype and is not the intended close-zoom interaction. The target interaction is a Google Earth-style continuous camera approach over a spherical globe: high magnification remains three-dimensional, centered on the selected geographic location, with progressively more detailed terrain and vector data. It must not flatten the globe into a 2D projection during zoom.

## Runtime and offline policy

No map tile server is required at runtime. The Windows CI installer must contain the generated Natural Earth vector layers and NOAA-derived height texture. If elevation data is unavailable at runtime, contour rendering is disabled rather than falling back to synthetic terrain.

## Remaining map-engine work

- Add land polygons and robust coastline/land masks; the current generated coastline linework is not a land/water fill.
- Add layer visibility, label collision, geographic picking and viewport clipping.
- Add interrupted Goode Homolosine and Winkel Tripel projection support.
- Add robust antimeridian/pole handling and map projection golden-image tests.
- Verify terrain UV orientation, polar behavior and relief exaggeration against known landmarks.
- Bundle a generated, checksummed ETOPO binary before claiming measured global terrain is enabled.
