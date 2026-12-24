# Map overlay layers

The globe is a layered geographic viewer, not a baked map image. Every overlay is an independent data/rendering layer with its own visibility, opacity, zoom thresholds, and data provenance.

## Required layers

1. **Elevation contours** — derived from the same elevation model as the shaded relief, not a separately misaligned image. Major contours are stronger; minor contours are faint and sparse. Contour interval adapts to zoom. Keep labels optional to avoid clutter.
2. **Unified water layer** — ocean fill from the DEM relief shader, lake polygons, and major river centerlines share one blue visibility control. Coastlines remain a separate vector stroke. Small waterways are intentionally omitted from the global dataset.
4. **Administrative boundaries** — country borders at global scale; first-level subdivisions (states/provinces) at regional scale; lower levels only when a regional dataset is available. Use thin, restrained strokes and optional labels. Do not imply disputed borders are universally settled; preserve source attributes and document the selected worldview.
5. **Settlements** — capital, major city, city, town and village points with name, population/rank when supplied. Label priority and density are zoom-dependent; declutter labels and avoid showing every settlement at once.
6. **Roads and transport** — major highways and trunk roads at global/regional scales; secondary/local roads and railways only at close zoom where detailed regional data is installed. Preserve feature classes so styling can distinguish them.

## Data-source strategy

### Compact offline global base
- **Natural Earth** is the first-choice global vector base for country and first-order administrative boundaries, populated places, major roads, railways, rivers, lakes and urban areas. It is public domain and provides generalized datasets at 1:10m, 1:50m and 1:110m scales. Select scale by zoom level rather than loading the most detailed geometry everywhere.
- Use Natural Earth lakes and major river centerlines for the global base. Ocean bathymetry is colored by the DEM shader; the same water toggle controls ocean fill, lakes and river centerlines.
- Natural Earth is deliberately generalized: it is suitable for global and continental views, not street navigation or complete local road coverage.

### Optional regional detail packs
- **OpenStreetMap** regional extracts can supply denser local roads, waterways, settlements, railways and administrative boundaries. Treat this as an optional installable/offline regional pack, not a mandatory global download. Retain OSM attribution and comply with ODbL share-alike/database obligations.
- **HydroSHEDS / HydroRIVERS** can be evaluated for hydrologically consistent river networks and flow-derived layers. Check the license and citation for each exact product before bundling; HydroSHEDS products can have differing source/license conditions. Do not assume every HydroSHEDS layer has identical terms.
- Keep the first global build small. Do not bundle full-resolution global OSM or multi-gigabyte hydrography grids. A user can add selected regional packs later.

## Rendering architecture

- Keep DEM relief in the globe material, and render vector overlays in separate Three.js groups/layers on the same sphere coordinate system. Do not bake vector linework into the DEM texture.
- Convert source vectors to compact, indexed runtime representations during build/data preparation. Split at the antimeridian, simplify geometry by zoom class, and preserve stable feature IDs and source attributes.
- The globe remains spherical at every zoom level. Place lines/polygons on a small altitude offset above the terrain surface to prevent z-fighting; do not flatten or morph the globe into a plane.
- Dense global overlays are loaded only when their zoom threshold is reached and the layer is enabled. Geographic vector tiles and regional clipping are still required for true viewport-based LOD.
- Each layer must support: visible/hidden, opacity, min/max zoom, style/class visibility, and source attribution. Labels must be collision-aware and prioritized.
- Default layer order: shaded relief and ocean/lake fill; coastline and major river linework; administrative boundaries; roads/railways; settlement symbols; labels; contour lines. Contours may be placed below labels and above relief.
- Blue water styling is a hard visual requirement. Suggested family: pale blue fills for lakes and ocean at global overview; slightly deeper blue for rivers; preserve contrast against the blue-white relief palette. Avoid coloring land blue.

## Scale and clutter rules

- Global view: country boundaries, major rivers/lakes, capitals and major cities, primary transport corridors, sparse major contours.
- Continental/regional view: first-order administrative boundaries, more settlements, major rivers and major roads. Small waterways remain excluded unless a separately installed regional dataset is explicitly enabled in a future version.
- Local view: only if a regional detail pack is installed, show lower-level administrative units, local streets and smaller waterways.
- Do not draw all vector features at all zoom levels. Use scale-dependent geometry and label filtering to keep frame time and visual hierarchy stable.

## Acceptance checks

- Each required layer can be switched independently without changing the DEM relief.
- Water polygons and river lines are blue and remain visually distinct.
- Country and first-level administrative boundaries align with coastlines and terrain.
- Major rivers do not jump across the antimeridian or produce long false segments.
- No visible z-fighting, pole singularities or line tearing during spherical rotation and close zoom.
- Labels do not overlap excessively and thin out at global zoom.
- Missing optional regional data degrades gracefully; the global base still works offline.
- Every bundled dataset has a recorded source, version/date, license, attribution and preparation command.


## Implemented offline build pipeline

The current branch builds the runtime package during CI rather than committing large generated binary assets:

- `scripts/build-map-data.py` downloads pinned Natural Earth Vector v5.1.2 sources and writes independent GeoJSON layers under `public/data/map/layers/`.
- `scripts/build-dem.py` resamples NOAA ETOPO 2022 60-arc-second source data into a 4320 × 2160, 5-arc-minute little-endian uint16 global texture.
- `scripts/build-dem-regions.py` builds optional 1-arc-minute regional packs in 256 × 256 tiles with one-sample shared borders and SHA-256 metadata.
- `scripts/build-geonames.py` writes a 256-shard offline gazetteer. The UI loads only the shard selected by the query's initial/token and keeps at most eight shards in memory.
- `scripts/validate-map-data.py` checks GeoJSON coordinate ranges, layer/DEM checksums, attraction metadata, GeoNames shard routing and optional regional tile integrity before packaging.
- `npm run prepare:map-data` runs the complete local preparation process. Python 3.12, NumPy and netCDF4 are required; the NOAA source grid is a one-time large download per clean workspace.
- The Windows workflow performs data preparation before Vite/Tauri packaging, so the packaged app contains the generated offline assets.

## Current implementation boundaries

The global base is intentionally generalized. Natural Earth 10m roads/railways are retained as global transport context; they are not a substitute for local street navigation. A user-selectable Geofabrik/OSM regional-pack installer and in-app region management are not yet implemented. The current renderer includes a unified ocean/lake/major-river water toggle, separate coastline and administrative-boundary vectors, global transport context, settlement markers and labels, feature-level zoom thresholds, and independent layer visibility. Dense vector files are fetched only when their zoom threshold is reached and the layer is enabled; once fetched, they are still global files rather than geographic viewport tiles. The global 5-arc-minute DEM is currently the only elevation texture sampled by the renderer. Regional 1-arc-minute packs have a builder and validator but are not yet streamed into the GPU.

Do not describe the map as a turn-by-turn navigation product. It is an offline geographic atlas and terrain context layer. Before release, verify DEM orientation against known coastlines/elevation samples and visually inspect poles, date line, close zoom, label density and layer alignment on target Windows hardware.
