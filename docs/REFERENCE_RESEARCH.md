# Open-source implementation research

Research date: 2026-12-24

This document records reusable engineering patterns reviewed for Love of Humanity. It is not a claim that third-party code has been copied into this repository.

## Desktop composition and shell integration

### WallpaperPlatform — https://github.com/eaengle/WallpaperPlatform
Useful patterns:
- WorkerW desktop-layer attachment instead of an always-on-top window.
- Tray-owned Wait/Run lifecycle; tray-only startup should not allocate a WebGL context.
- Separate desktop helper, tray helper, and event bridge.
- Diagnostic output for shell window handles and monitor geometry.

Adopted direction: use a dedicated wallpaper-layer integration, retain the app in the notification area, and make rendering suspendable independently of process lifetime.

### tauri-plugin-wallpaper — https://github.com/thembalawi/tauri-plugin-wallpaper
Useful patterns:
- Explicit attach/detach and pin/unpin modes.
- Capability detection before enabling desktop integration.
- Interactive input forwarding without replacing Explorer's icon layer.
- Occlusion events for full-screen apps, locked sessions, display-off, and covered desktop states.
- Recovery events for Explorer/desktop shell rebuilds.

Adopted direction: use the maintained plugin rather than maintaining a fragile one-off WorkerW implementation. The app uses the Tauri 2.12-compatible 4.1.0 line; the plugin's current main branch requires Tauri 2.13+, so versions must remain paired.

Important distinction: wallpaper-layer attachment alone does not implement an exclusion zone. The repository now has a separate opt-in Windows Shell COM implementation in `desktop_icons.rs` with transactional movement and a persisted undo journal. It remains unverified on real Windows devices and deliberately refuses Auto Arrange mode. Do not claim release-ready behavior until icon interaction, restore, Explorer recovery, mixed-DPI and multi-monitor tests pass.

## Globe and terrain rendering

### Terra — https://github.com/fintelia/terra
Useful patterns:
- Elevation as height fields plus normal/albedo data rather than one monolithic globe texture.
- Tile streaming and local caching.
- Sphere-mapped continuous distance-dependent LOD to avoid visible tile popping.
- Coarse global representation with progressive refinement.

Adopted direction: a multiresolution terrain pipeline with a coarse global globe and higher-resolution local map tiles. We should not pull Terra wholesale: its project is work in progress, requires substantial external datasets, and its high-detail target is beyond this product's first useful release.

### MapGPU — https://github.com/mgurbuz-tr/mapgpu
Useful patterns:
- Separate render layers for raster terrain, vector features, hillshade, and labels.
- GPU-oriented map rendering and common geospatial formats (GeoJSON/vector tiles/raster tiles).
- Reusable map and globe concepts.

Adopted direction: keep terrain relief, contour decoration, coastlines, administrative boundaries, and labels as independent layers so style and LOD can be controlled separately.

## Offline globe and local-data research

### CesiumJS — https://github.com/CesiumGS/cesium

CesiumJS is the strongest reference for the requested Google Earth-like interaction: a WGS84 globe, camera navigation, terrain providers, imagery layers, and 3D Tiles. Its repository includes an Offline Guide and explicitly supports user-provided local/offline content sources; Cesium ion is optional rather than mandatory. The renderer is Apache-2.0.

Adoption decision: keep CesiumJS as the benchmark and fallback candidate, but do not replace the current renderer until a packaged Windows prototype proves that local terrain/imagery providers, Tauri asset serving, memory use, and desktop-layer integration work together. A wholesale engine swap now would add substantial integration risk.

### three-globe — https://github.com/vasturiano/three-globe

The Three.js globe library exposes a globe tile-engine callback with XYZ tile coordinates, zoom levels, and a tile cache, alongside separate globe imagery and bump/terrain imagery. This is a useful near-term reference because the application already uses Three.js.

Adoption decision: borrow the tile-pyramid, cache, and level-of-detail design rather than adding a second globe abstraction immediately. Tile requests in this application must resolve to bundled files or an explicit local data package; no public tile URL may be a runtime dependency.

### Offline data strategy

- **Base install:** include a coarse global surface/land-water representation, global elevation at a modest resolution, country/coastline vectors, and attribution/manifest/checksums. The globe must remain useful with networking disabled.
- **Regional detail packs:** distribute higher-resolution elevation, imagery, and optional vector detail as versioned offline packs. The app can install/update these packs when a network is available, then read them entirely from local storage.
- **Build reproducibility:** generate assets in CI or a pinned data-preparation pipeline; record source version, license, bounds, dimensions, byte size, and SHA-256. Fail packaging if required baseline assets are absent.
- **Rendering:** use a spherical quadtree/tile pyramid and camera-distance LOD. Keep the globe spherical at every scale; refine terrain geometry and imagery progressively as the camera approaches. Missing high-resolution tiles must retain the last valid parent tile.
- **Network isolation:** the rendering path must never fetch public XYZ/WMTS URLs. Any future update service is separate from map rendering and must leave the installed offline data usable.

## Licensing and reuse policy

- Prefer published APIs, documented algorithms, and small independently implemented patterns.
- Preserve attribution and license notices when any source code is copied.
- Do not transplant large code blocks without checking exact file-level license and dependency compatibility.
- Keep third-party dependencies version-pinned where native WebView ABI compatibility matters.

## Current implementation boundary

The repository now includes an initial Tauri wallpaper-layer integration and occlusion-aware rendering control. The current shader still uses procedural terrain noise; it is a visual prototype, not a geographic dataset renderer. An optional ETOPO height-texture preparation path and generated Natural Earth vector layers now exist. Multiresolution terrain/LOD, land polygons, cartographic validation, Explorer recovery, mixed-DPI/multi-monitor verification, and Windows runtime acceptance remain open work.

## Updated map product priority: offline satellite imagery first

Product decision (2026-12-24): **global offline satellite imagery is the primary map requirement; 3D terrain/buildings are optional enhancements.** The map must remain useful with networking disabled. Do not make photogrammetric 3D Tiles, Google services, or a live tile endpoint a prerequisite for map rendering.

### Imagery source findings

- **EOX Cloudless Sentinel-2 global mosaic:** nominal 10 m imagery over global land, annual updates. Its published 2025 viewing-ready global package is approximately 856 GB as MapCache SQLite or 1,018 GB as GeoPackage (EPSG:3857); EPSG:4326 packages are approximately 559/633 GB. The product is commercial and attribution/restricted-use licensed, so do not bundle or redistribute it until the exact license and delivery terms are cleared. This is a realistic quality/size benchmark, not an assumed free dependency. See https://cloudless.eox.at/documentation/faq and https://collections.eurodatacube.com/eoxcloudless-s2-global-mosaic-10/.
- **ESA/Copernicus Sentinel-2 annual cloudless composites:** ESA documents 10 m RGB/NIR cloudless annual composites for 2020 and 2021 as COGs. They are suitable candidates for a reproducible open-data pipeline, but verify the exact imagery product's license, attribution, coverage, and current access terms before packaging. Do not confuse these RGB composites with ESA WorldCover land-classification maps. See https://documentation.dataspace.copernicus.eu/Data/SentinelMissions/Sentinel2.html and https://esa-worldcover.org/en/data-access.
- **ESA WorldCover:** 10 m land-cover classification, not a natural-color satellite basemap. It may be used as an optional thematic layer, never as a substitute for satellite imagery.
- **MapTiler Satellite offline offering:** advertises global downloadable satellite imagery at around 500 GB in WebP (or around 1 TB TIFF). Treat it as a commercial candidate requiring license review, not a free/open asset. See https://www.maptiler.com/news/2022/01/free-access-to-10m-global-satellite-map/.
- **Sub-meter aerial/photogrammetric coverage:** cannot be assumed globally available as a free, redistributable offline dataset. Do not promise Google Earth-level building imagery worldwide.

### Implementation requirements

1. Separate raster imagery from terrain and 3D building rendering. Satellite imagery must render correctly on the spherical globe even when terrain/building layers are disabled.
2. Use a multi-resolution raster tile pyramid with parent-tile fallback, progressive refinement, prefetch around the camera, bounded memory/disk cache, and a manifest recording source, version/date, CRS, zoom range, bounds, attribution, license, byte size, and checksums.
3. Ship a genuinely useful coarse global offline image layer in the base installation. Offer higher-resolution offline regional packs; a user may choose to download a much larger global 10 m package separately if licensing and storage permit.
4. No runtime dependency on public XYZ/WMTS URLs. Network access may only be used by an explicit pack download/update workflow; installed packs must continue working offline.
5. Do not upscale a 10 m source and label it as higher-resolution imagery. At zoom levels beyond the source's actual ground sampling distance, clearly preserve the last valid tile or show a transparent/no-data state with an honest scale indication; never invent detail.
6. 3D terrain can be layered over the same imagery using local elevation tiles. 3D buildings are a later optional layer, with OSM height-based extrusions as a lower-detail fallback where permitted data is available. Neither may block or degrade the primary 2D-on-globe satellite map.
7. Validate actual packaged builds with networking disabled, including globe-to-local zoom, tile boundary continuity, missing-tile fallback, cold start, memory limits, and attribution visibility.

### Revised acceptance order

P0: offline global imagery baseline, true spherical camera zoom, multiresolution tile loading, local tile serving, robust fallback and attribution.
P1: optional local elevation relief and hillshade.
P2: optional building footprints/height extrusion and selected high-detail 3D datasets.
P3: contour lines and other cartographic decoration.

This replaces any earlier interpretation that Google Earth-style photogrammetric 3D is the core deliverable.

