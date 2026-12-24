# Open-source implementation research

Research date: 2026-12-25

This document records engineering patterns and data-source decisions relevant to the current Love of Humanity design. It is not a claim that third-party code has been copied into this repository.

## Current product decision

Love of Humanity is a lightweight, offline-first relief globe for the Windows desktop. The globe remains spherical at every scale; zoom and camera approach replace the earlier sphere-to-flat-map morph. The base map is a compact measured elevation texture plus generalized vector context, not a global satellite-imagery archive.

Selected base:
- NOAA ETOPO 2022, resampled to a 4320 × 2160 (5-arc-minute) uint16 global height/bathymetry texture, about 17.8 MiB.
- Natural Earth v5.1.2 global vector context: coastlines, administrative boundaries, lakes, major river centerlines, selected roads, railways and settlements.
- GeoNames offline gazetteer built into 256 gzip shards and loaded by query with a bounded eight-shard cache.
- Optional 1-arc-minute regional DEM packs have a build/validation format and a runtime loader that stitches one selected region into a bounded GPU texture at close zoom; no default pack is bundled.

Do not bundle a global 10 m Sentinel-2 mosaic, hundreds of GB of imagery, full-resolution global OSM, or unnecessary high-resolution terrain meshes. Small and useful is preferable to technically impressive but oversized data.

## Desktop composition and shell integration

### WallpaperPlatform — https://github.com/eaengle/WallpaperPlatform
Useful patterns:
- WorkerW desktop-layer attachment instead of an always-on-top window.
- Tray-owned lifecycle and separation between visual surface and background process.
- Diagnostic output for shell window handles and monitor geometry.

Adopted direction: use a dedicated wallpaper-layer integration, retain the app in the notification area, and make rendering suspendable independently of process lifetime.

### tauri-plugin-wallpaper — https://github.com/thembalawi/tauri-plugin-wallpaper
Useful patterns:
- Explicit attach/detach and pin/unpin modes.
- Capability detection before enabling desktop integration.
- Interactive input forwarding without replacing Explorer's icon layer.
- Occlusion/recovery events for full-screen apps and desktop shell rebuilds.

Adopted direction: use the maintained plugin rather than maintaining a fragile one-off WorkerW implementation. The app uses the Tauri 2.12-compatible 4.1.0 line; plugin versions must remain paired with their supported Tauri version.

Important distinction: wallpaper-layer attachment alone does not implement an exclusion zone. The repository has a separate opt-in Windows Shell COM implementation with transactional icon movement and a persisted undo journal. It remains unverified on real Windows devices and deliberately refuses Auto Arrange mode. Do not claim release-ready behavior until drag/drop, context menus, restore, Explorer recovery, mixed-DPI and multi-monitor tests pass.

## Globe and terrain rendering

### Terra — https://github.com/fintelia/terra
Useful patterns:
- Elevation as height fields plus derived normal data rather than a single baked globe image.
- Tile streaming and local caching.
- Sphere-mapped distance-dependent LOD with parent fallback to avoid visible tile popping.

Adopted direction: keep a coarse global representation and progressively refine selected local regions. Do not pull Terra wholesale; its data and integration requirements exceed the first useful release.

### MapGPU — https://github.com/mgurbuz-tr/mapgpu
Useful patterns:
- Separate render layers for raster terrain, vector features, hillshade and labels.
- GPU-oriented map rendering and common geospatial formats.

Adopted direction: keep relief, contours, water, coastlines, boundaries, transport and labels as independent layers so visibility and scale thresholds can be controlled separately.

### CesiumJS — https://github.com/CesiumGS/cesium
CesiumJS is a strong reference for WGS84 globe navigation, camera controls, terrain providers and local/offline content sources.

Adoption decision: use it as a benchmark, not an automatic engine replacement. A wholesale swap would add integration risk; evaluate only if a packaged Windows prototype proves it improves local DEM streaming, memory use and Tauri asset serving.

### three-globe — https://github.com/vasturiano/three-globe
The Three.js globe library demonstrates tile-engine callbacks, zoom-level selection and tile caching.

Adoption decision: borrow the tile-pyramid, cache and level-of-detail design rather than adding a second globe abstraction. Runtime tile requests must resolve to bundled files or explicit local packs; no public tile URL may be a runtime dependency.

## Data-source and licensing decisions

- **NOAA ETOPO 2022:** selected global elevation and bathymetry source. Keep source/version, DOI, dimensions, encoding, attribution and SHA-256 in build metadata.
- **Natural Earth v5.1.2:** selected generalized global vector context; public domain. It is not street-level, cadastral or survey-grade.
- **GeoNames:** selected offline place-name source under CC BY 4.0. Preserve attribution and validate multilingual search aliases.
- **OpenStreetMap regional extracts:** possible future optional local-detail packs only. Check exact extract coverage and ODbL share-alike/database obligations before distribution.
- **HydroSHEDS/HydroRIVERS:** possible future hydrology research only. Verify the exact product's license and citation; do not assume all products share identical terms.
- **Satellite imagery:** not part of the current base-map plan. Do not add a large global imagery dependency without an explicit product decision and measured size/quality benefit.

## Performance and implementation policy

- Use Rust where native Windows integration or profiling demonstrates a benefit: Shell COM, lifecycle coordination, and potentially future local tile/index access.
- Do not force ordinary UI or build-time data preparation into Rust without profiling evidence. The current Python builders run in CI; the runtime search path is bounded by 256 shards and an eight-shard cache.
- Keep idle/reduced-motion rendering throttled; restore full-rate rendering for drag, zoom and focus transitions.
- Keep decoded map data and GPU textures bounded. Avoid downloading or decoding a global high-resolution raster at startup.
- Treat build output size, cold-start latency, memory and integrated-GPU frame time as acceptance metrics.

## Current implementation boundary

Implemented foundations:
- Tauri wallpaper-layer integration, tray controls and occlusion-aware lifecycle.
- Opt-in Windows Shell icon exclusion with an undo journal; still awaiting real-device acceptance.
- Spherical globe navigation with exponential zoom and no flat projection morph.
- NOAA global 5-arc-minute DEM generation and shader-derived relief normals/contours.
- Natural Earth global vector layers, unified ocean/lake/major-river visibility, separate coastlines and zoom-triggered dense overlays.
- Offline GeoNames 256-shard index, query-driven loading and bounded LRU cache.
- Optional 1-arc-minute regional DEM builder, runtime GPU texture loader, SHA-256 verification, shared-edge stitching, feathered global fallback and synthetic regression tests.

Not yet implemented or accepted:
- Runtime regional DEM tile streaming into GPU textures and true terrain LOD.
- Geographic vector tiles/viewport clipping; current overlays are global files.
- Regional pack installer/manager and regional OSM data.
- Full cartographic validation at poles/date line and label collision at all scales.
- Real Windows multi-monitor/mixed-DPI, Explorer recovery, file-operation and GPU-performance acceptance.
- Full curriculum/source verification.

A successful CI build does not replace real Windows device testing.

## Licensing and reuse policy

- Prefer published APIs, documented algorithms and small independently implemented patterns.
- Preserve attribution and license notices for all data and copied source.
- Do not transplant large code blocks without checking exact file-level license and dependency compatibility.
- Keep native dependencies version-pinned where WebView/Tauri ABI compatibility matters.
