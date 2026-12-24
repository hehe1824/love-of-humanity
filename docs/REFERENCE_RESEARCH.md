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

## Selected offline imagery stack and build pipeline

Decision (2026-12-24): use an open-data-first stack; do not depend on Google/MapTiler/EOX runtime services or proprietary global imagery.

### Selected source hierarchy

1. **Base globe imagery: NASA Blue Marble: Next Generation (500 m).** Use a single consistent monthly or annual-style global natural-colour composite for the always-installed fallback, including oceans and land. It is deliberately a far-zoom layer, not a close-zoom detail source. NASA publishes global 500 m tiled imagery and GeoTIFF/JPEG downloads. Source: https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/base-map/.
2. **Primary high-resolution land imagery: Copernicus Sentinel-2 L2A WorldCover Annual Cloudless Mosaic RGBNIR (10 m).** Start with the official 2020/2021 annual cloudless COG products documented by Copernicus Data Space. Use B04/B03/B02 as natural-colour RGB; retain B08 only if a future vegetation/NIR layer needs it. Sentinel data are free/open and may be reproduced, distributed, adapted and combined under the Copernicus Sentinel data licence, with appropriate source notice. This mosaic is land-focused and may still have data gaps in persistently cloudy tropical rainforest areas; do not silently fill gaps with fabricated/upscaled detail. Sources: https://documentation.dataspace.copernicus.eu/Data/SentinelMissions/Sentinel2.html and https://cds.climate.copernicus.eu/licences/ec-sentinel.
3. **Gap-fill / alternate temporal source:** use Landsat Collection 2 Level-2 surface reflectance only where Sentinel-2 has persistent no-data and where a properly composited cloud-masked product can be built. Keep its actual ~30 m source resolution visible in metadata and scale labels; do not resample it and claim 10 m. USGS states Landsat archive products are available at no cost. Source: https://www.usgs.gov/landsat-missions/landsat-data-access.
4. **Optional relief:** use Copernicus DEM GLO-30 where the exact public licence and distribution conditions are met; use GLO-90 as a lower-resolution fallback. This is a DSM (includes buildings/vegetation), not a bare-earth terrain model. Attribute the data as required. Source: https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM.
5. **Not selected as a required dependency:** EOX Cloudless/MapTiler commercial global mosaics, Google Photorealistic 3D Tiles, or any public online XYZ/WMTS endpoint. They may be evaluated later as optional licensed add-ons, but must not gate offline rendering or be bundled without rights review.

### Packaging decision

- Always-installed base: NASA Blue Marble global layer + low-resolution land/ocean mask + attribution and data manifest. This guarantees an offline global globe with a small predictable footprint.
- Optional global high-resolution pack: Sentinel-2 10 m cloudless mosaic. Its true global storage footprint must be measured from the official source before promising a download size; offer it as a separate large package, not part of the Windows installer.
- Regional high-resolution packs: same Sentinel-2 10 m source, clipped by user-selected geographic regions and emitted as independently installable packages. Start with Asia / China surroundings as a candidate pack only after user prioritizes it; do not assume it is already bundled.
- Persistent-cloud gaps: show a no-data overlay or use explicitly labelled Landsat 30 m fallback where quality permits. Never stretch the 500 m base image to masquerade as local high-resolution imagery.
- All packages include source/product ID, acquisition/composite year, resolution, CRS, geographic bounds, tile scheme, attribution, licence text, file count, byte count, SHA-256 and generation-tool versions.

### Reproducible data preparation

1. Acquire official Sentinel-2 annual cloudless COGs and Blue Marble source tiles in a pinned preparation job. Do not scrape rendered map websites or undocumented tile services.
2. Inspect source metadata and coverage; build a coverage/no-data mask and validate RGB band order and radiometry.
3. Reproject/warp to the chosen globe tile scheme with GDAL. Generate a multiresolution raster pyramid; preserve native resolution metadata and never generate synthetic higher zoom detail.
4. Store offline raster tiles in a local package format. Prefer an indexed SQLite/MBTiles container for WebMercator regional packages where appropriate; for globe-native polar coverage, use a geodetic tile scheme or local COG/quadtree rather than forcing all data through EPSG:3857. GDAL supports MBTiles and raster tile generation; choose the exact tiling scheme after a prototype proves seamless spherical UV mapping.
5. Add a local-only Rust/Tauri tile reader with bounded LRU memory cache, disk cache, parent-tile fallback, request cancellation, and progressive refinement. Runtime renderer must not fetch external URLs.
6. Keep raster imagery independent from elevation geometry. Map the same RGB imagery to the sphere first; optionally drape it over local terrain tiles in a later stage.
7. Automated validation: compare known coastlines/landmarks, check georeferencing and seams, sample representative tropical/cloudy regions, test pole/dateline handling, and run the packaged app with networking disabled.

### Implementation milestones

A. Build a data-only proof: package Blue Marble base + a small Sentinel-2 regional COG sample, render it on the current Three.js sphere with true camera zoom and parent fallback.
B. Measure image quality, package size, cold-load latency, GPU/CPU/memory and tile seams on Windows.
C. Implement the full offline tile manifest/installer and optional region-pack manager only after A passes.
D. Add Copernicus DEM relief as a separate toggle; later add OSM-derived building extrusions as optional vector/3D Tiles content.

Do not start with a world-sized 10 m download or a full renderer rewrite. Prove the end-to-end offline path with a bounded sample first.

## Atmospheric shell and offline-first visual requirements

Product decision (2026-12-24): add a subtle atmospheric-scattering shell around the globe to create a convincing space-view limb. This effect is procedural shader rendering and requires no network or external imagery data.

Implementation notes:
- Render a second concentric sphere just outside the planet surface, with a very small radial gap (initial prototype radius 1.315 vs planet radius 1.28).
- Use a view-angle/Fresnel scattering term: strongest at the horizon/limb, rapidly fading toward the disk centre. Use restrained pale cyan/blue-white, low opacity, no neon outline, no thick opaque halo.
- Keep depth testing enabled and depth writing disabled; use a transparent/additive-style material. Validate sorting and occlusion against the globe, country/coastline vectors, and any future satellite imagery.
- The atmosphere must remain visually subordinate to the satellite imagery and should not wash out local detail when the camera zooms close to the surface. Fade or attenuate the shell as the camera enters local-map scale if necessary.
- Keep the effect entirely local and deterministic; no atmospheric textures or network requests are required for the first version.

Offline-first acceptance:
- The application starts and displays its globe, base imagery, and atmospheric limb with networking physically disabled.
- Atmospheric rendering does not depend on the elevation data being present.
- Satellite imagery stays legible under the atmosphere at all zoom levels; close-up camera views do not show a giant translucent sphere or unexpected clipping.
- GPU cost remains small on integrated graphics; pause/reduced-motion behavior remains unchanged.

## Lightweight offline map budget (supersedes any global high-resolution bundle assumption)

Product constraint (2026-12-24): Love of Humanity is a lightweight desktop idle/wallpaper application, not a GIS workstation. Offline data must be small and carefully selected. Do NOT bundle a global 10 m Sentinel-2 mosaic or require hundreds of GB. A technically impressive dataset that makes the app huge is a product failure.

### Proposed storage budgets (engineering targets; validate by prototype)
- **Base installer map-data increment: target <= 20 MB, hard review threshold 30 MB.** Include one compressed global natural-colour globe image at a resolution appropriate to space view, a tiny coverage/land mask if needed, attribution and manifest. The exact Blue Marble source resolution and encoding must be selected by measured visual quality/bytes; do not preserve a 500 m source at full raw resolution if a smaller image looks indistinguishable at the app's normal globe size.
- **Optional first regional pack: target 50-150 MB; hard review threshold 250 MB.** One small, user-selected region only, with imagery detail sufficient for a meaningful closer view. Use 10 m Sentinel-2 only where it adds visible value; aggressively crop to region, use efficient WebP/AVIF or JPEG tiles where supported, and retain native source-resolution metadata.
- **No mandatory global high-resolution pack.** A full global Sentinel-2 package is not part of the product plan. It may be documented as an external advanced dataset only, not a normal download prompt.
- **Runtime memory:** bounded decoded tile cache; do not decode a whole global raster into GPU memory. Load visible tiles plus a small prefetch ring and evict least-recently-used tiles.
- **Idle footprint:** when the globe is hidden/occluded or the app is idle, rendering and tile work should suspend/reduce; no background map downloading.

### Revised data-source choice
- Use NASA Blue Marble or an equivalent openly licensed low-resolution global natural-colour composite only as the tiny always-available overview layer. Generate and measure a compact equirectangular texture suitable for the sphere; retain enough resolution for the actual on-screen globe, not for hypothetical extreme zoom.
- Use Sentinel-2 10 m data only for small optional regional packs. Prefer one compact demonstration region for the first prototype; do not start a global acquisition job.
- Do not add Landsat global gap-fill by default; use the global overview layer in cloudy/no-data regions. If a regional pack has gaps, preserve no-data rather than silently inventing detail.
- Defer global DEM. Add a small optional regional DEM only if the relief improvement is visually meaningful and within the same regional-pack budget.
- Defer 3D buildings and photogrammetry until the imagery and interaction pipeline is stable. They must be optional packs and must never inflate the base install.

### Visual and packaging rules
- At far zoom, show the compact global image and subtle atmosphere.
- At closer zoom without a regional pack, keep the globe/imagery honest; do not imply unavailable detail with sharpening, synthetic texture, or stretched pixels. Show a subtle "detail pack not installed" affordance only if it does not disrupt the wallpaper presentation.
- With a regional pack installed, progressively refine only the tiles intersecting the camera view; preserve parent imagery while child tiles load.
- Build reports must list installer size, base imagery bytes, each optional pack size, peak decoded tile memory, and GPU texture memory. Reject unexplained growth.
- The app must remain responsive and visually stable on ordinary integrated-GPU Windows hardware.

This lightweight budget supersedes the earlier suggestion to treat a global 10 m imagery pack as a normal deliverable. The product target is a compact offline globe with selective high-detail regions, not a global offline Google Earth clone.

## Compact relief-map approach: DEM-derived normals plus contour bands

User clarification (2026-12-24): the desired relief treatment is the previously supplied visual reference: restrained layered elevation bands/contour curves, not high-resolution terrain meshes or photogrammetry. Prefer a small global height dataset and derive the visual layers from it.

### Selected approach
- Retain a compact global DEM/height raster as the single source of truth. The existing NOAA ETOPO 2022 60-arc-second preparation path is a suitable prototype source; downsample to a measured resolution appropriate for the globe rather than keeping a large raw source. Candidate output: 2048x1024, 16-bit height + validity mask (~8 MiB uncompressed); benchmark 1024x512 (~2 MiB) as the lighter base. Do not commit to the larger size until visual comparison proves it necessary.
- Generate a normal map from neighboring height samples (or derive normals in the shader from the height texture). A separate high-resolution normal download is unnecessary; the normal map is a derivative, not an independent geographic dataset.
- Generate contour isolines/bands from the same DEM. For the initial globe, prefer shader-based contour bands/lines using height samples and configurable interval/line width; alternatively generate a compact contour vector/texture offline if shader artifacts or polar seams are unacceptable.
- Apply a restrained hypsometric palette and thin pale contour lines inspired by the supplied reference. This is a cartographic relief style, not satellite imagery. Keep it as a toggleable overlay so satellite imagery remains the primary surface appearance.
- No high-resolution DEM, local terrain mesh, global 3D building model, or per-region high-detail pack is required for the first release.

### Rendering and data rules
1. Keep one compact DEM texture with explicit min/max elevation and validity mask; use 16-bit samples to preserve useful height precision.
2. Derive normals using geodesically-aware neighbor spacing (longitude spacing shrinks with latitude); avoid treating the equirectangular grid as uniform in both axes.
3. Contours must come from measured DEM values, not procedural random noise. Set interval/opacity so lines remain subtle at global scale and do not shimmer while rotating.
4. Handle no-data, poles, and the longitude wrap seam explicitly. Do not draw contour lines across missing-data regions.
5. The relief layer must be independent of imagery, atmosphere, and camera controls. It must work offline and remain low cost on integrated GPUs.
6. Keep the compact data budget: compare 1024x512 and 2048x1024 assets, include dimensions/bytes in the manifest, and choose the smallest version that still produces acceptable visible relief at the normal desktop globe size.

### Revised priority
P0: compact global height raster + normal derivation + subtle contour overlay + offline globe.
P1: compact global imagery only if it fits the base installer budget; otherwise use a separate small optional imagery pack.
P2: optional regional imagery detail only if there is a demonstrated user need.
Defer high-resolution terrain meshes, global 3D buildings, and photogrammetry.
