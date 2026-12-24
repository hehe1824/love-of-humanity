# Map overlay layers

The globe is a layered geographic viewer, not a baked map image. Every overlay is an independent data/rendering layer with its own visibility, opacity, zoom thresholds, and data provenance.

## Required layers

1. **Elevation contours** — derived from the same elevation model as the shaded relief, not a separately misaligned image. Major contours are stronger; minor contours are faint and sparse. Contour interval adapts to zoom. Keep labels optional to avoid clutter.
2. **Water bodies** — oceans, lakes, reservoirs where data exists, rendered with a consistent blue fill. Coastlines remain a separate boundary stroke.
3. **Rivers and waterways** — blue lines, with width/class hierarchy (major rivers first at global scale; smaller waterways only at close zoom). River geometry is independent from water polygons but uses the same blue palette.
4. **Administrative boundaries** — country borders at global scale; first-level subdivisions (states/provinces) at regional scale; lower levels only when a regional dataset is available. Use thin, restrained strokes and optional labels. Do not imply disputed borders are universally settled; preserve source attributes and document the selected worldview.
5. **Settlements** — capital, major city, city, town and village points with name, population/rank when supplied. Label priority and density are zoom-dependent; declutter labels and avoid showing every settlement at once.
6. **Roads and transport** — major highways and trunk roads at global/regional scales; secondary/local roads and railways only at close zoom where detailed regional data is installed. Preserve feature classes so styling can distinguish them.

## Data-source strategy

### Compact offline global base
- **Natural Earth** is the first-choice global vector base for country and first-order administrative boundaries, populated places, major roads, railways, rivers, lakes and urban areas. It is public domain and provides generalized datasets at 1:10m, 1:50m and 1:110m scales. Select scale by zoom level rather than loading the most detailed geometry everywhere.
- Use Natural Earth hydrography polygons/lines for global lakes and major rivers. Fill all water polygons in the same blue family; river linework uses a brighter blue.
- Natural Earth is deliberately generalized: it is suitable for global and continental views, not street navigation or complete local road coverage.

### Optional regional detail packs
- **OpenStreetMap** regional extracts can supply denser local roads, waterways, settlements, railways and administrative boundaries. Treat this as an optional installable/offline regional pack, not a mandatory global download. Retain OSM attribution and comply with ODbL share-alike/database obligations.
- **HydroSHEDS / HydroRIVERS** can be evaluated for hydrologically consistent river networks and flow-derived layers. Check the license and citation for each exact product before bundling; HydroSHEDS products can have differing source/license conditions. Do not assume every HydroSHEDS layer has identical terms.
- Keep the first global build small. Do not bundle full-resolution global OSM or multi-gigabyte hydrography grids. A user can add selected regional packs later.

## Rendering architecture

- Keep DEM relief in the globe material, and render vector overlays in separate Three.js groups/layers on the same sphere coordinate system. Do not bake vector linework into the DEM texture.
- Convert source vectors to a compact, indexed, tiled runtime representation during a build/data-preparation step. Split at the antimeridian, clip to tiles, simplify geometry by zoom level, and preserve stable feature IDs and source attributes.
- For the globe, place lines/polygons on a small altitude offset above the terrain surface to prevent z-fighting. Drape geometry over the sphere; do not use flat equirectangular screen-space coordinates while the globe is spherical.
- When transitioning to the flat map view, use the same geographic coordinates and layer data, changing projection/render transform rather than loading a separate unrelated map.
- Each layer must support: visible/hidden, opacity, min/max zoom, style/class visibility, and source attribution. Labels must be collision-aware and prioritized.
- Default layer order: shaded relief and water fill; water polygons/coastline; rivers; administrative boundaries; roads/railways; settlement symbols; labels; contour lines. Contours may be placed below labels and above relief.
- Blue water styling is a hard visual requirement. Suggested family: pale blue fills for lakes and ocean at global overview; slightly deeper blue for rivers; preserve contrast against the blue-white relief palette. Avoid coloring land blue.

## Scale and clutter rules

- Global view: country boundaries, major rivers/lakes, capitals and major cities, primary transport corridors, sparse major contours.
- Continental/regional view: first-order administrative boundaries, more settlements, secondary rivers and major roads.
- Local view: only if a regional detail pack is installed, show lower-level administrative units, local streets and smaller waterways.
- Do not draw all vector features at all zoom levels. Use scale-dependent geometry and label filtering to keep frame time and visual hierarchy stable.

## Acceptance checks

- Each required layer can be switched independently without changing the DEM relief.
- Water polygons and river lines are blue and remain visually distinct.
- Country and first-level administrative boundaries align with coastlines and terrain.
- Rivers do not jump across the antimeridian or produce long false segments.
- No visible z-fighting, pole singularities, or line tearing during globe rotation and flat-map transition.
- Labels do not overlap excessively and thin out at global zoom.
- Missing optional regional data degrades gracefully; the global base still works offline.
- Every bundled dataset has a recorded source, version/date, license, attribution and preparation command.


## Implemented offline build pipeline

The current branch builds the runtime package during CI rather than committing large generated binary assets:

- `scripts/build-map-data.py` downloads the pinned Natural Earth Vector v5.1.2 source files and writes six independent GeoJSON files under `public/data/map/layers/`.
- `scripts/build-dem.py` downloads the NOAA ETOPO 2022 60-arc-second global NetCDF grid and area-averages it to a 4320 × 2160, 5-arc-minute little-endian uint16 texture at `public/data/earth-dem-5min.u16`.
- `scripts/validate-map-data.py` checks required GeoJSON layers, geometry types, provenance metadata and exact DEM byte length before packaging.
- `npm run prepare:map-data` runs the complete local preparation process. Python 3.12, NumPy and netCDF4 are required; the NOAA source grid is a one-time large download per clean workspace.
- The Windows workflow performs data preparation before Vite/Tauri packaging, so the packaged app contains the generated offline assets.

## Current implementation boundaries

The global base is intentionally generalized. Natural Earth 10m roads/railways are retained as global transport context; they are not a substitute for local street navigation. A user-selectable Geofabrik/OSM regional-pack installer and in-app region management are not yet implemented. The current global map renderer includes lake polygons, river/boundary/transport linework, settlement markers and name labels, feature-level zoom thresholds, independent layer visibility, and the shared sphere-to-equirectangular projection blend. Contours are derived from the same DEM shader as the relief.

Do not describe the map as a turn-by-turn navigation product. It is an offline geographic atlas and terrain context layer. Before release, verify the generated DEM orientation against known coastlines/elevation samples and perform visual checks at the poles, date line, and projection transition on the target Windows device.
