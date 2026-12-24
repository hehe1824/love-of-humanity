# Love of Humanity

A Windows desktop knowledge companion: a quietly rotating blue-white relief globe, temporary cross-disciplinary learning moments, and a tray-managed desktop presence.

## Design principles

- The globe is an independent 3D object visually placed on the desktop wallpaper plane, with a soft ambient contact shadow.
- Blue and white dominate the visual language. Terrain relief and decorative contour lines share one material language.
- Close zoom stays on the 3D spherical globe, approaching a selected region continuously instead of morphing into a flat map.
- Knowledge moments are temporary and restore the clean globe state when finished.
- The app is managed from the Windows notification area. It does not replace Explorer or take over file operations.
- Rust is used where native Windows integration, scheduling, or measured performance needs justify it. Ordinary UI/content remains TypeScript.

## Development

Requirements: Windows 10/11, Rust toolchain, Node.js LTS and npm, MSVC C++ Build Tools, and WebView2 Runtime.

Install dependencies and run in development:

```powershell
npm install
npm run tauri dev
```

Build installers:

```powershell
npm run tauri build
```

The Tauri bundle is configured to produce NSIS and MSI installers.

## Desktop layer

The application uses `tauri-plugin-wallpaper` to attach the scene to the desktop wallpaper layer, behind Explorer's desktop icons. The tray controls visibility, pause/resume, next knowledge, immersive mode, settings, and exit.

The plugin provides desktop capability detection and occlusion monitoring. Full-screen/covered desktop states should suspend the scene. Desktop shell recovery and multi-monitor behavior must still be verified on real Windows systems.

## Current implementation status

This repository is still an active development build, not a release-certified application.

Implemented foundations:
- Tauri 2 shell with notification-area menu.
- Desktop wallpaper-layer attach/detach integration.
- Basic occlusion-aware rendering suspension.
- Blue-white globe relief uses measured NOAA ETOPO 2022 elevation. If the global texture is unavailable, the renderer shows a neutral globe with no invented terrain or contour lines.
- Generated Natural Earth coastlines, administrative boundaries, major roads, railways, settlements, lakes and major river centerlines are rendered as independent spherical vector layers.
- Persisted preferences for automatic knowledge, display interval, card duration, reduced motion, Windows launch-at-sign-in, unified spherical map layers, and opt-in desktop icon exclusion.
- Runtime validation of the knowledge catalogue and unit tests for validation/scheduler behavior.
- Idle/reduced-motion render throttling; static scenes repaint at a low rate and user motion/focus restores full-rate rendering.
- The globe remains spherical at every zoom level; zoom and camera approach replace the former sphere-to-flat-map morph.
- Subject-balanced sample knowledge scheduler.

Not yet production-complete:
- Windows CI generates and validates the NOAA ETOPO 5-arc-minute global texture, Natural Earth vector layers, and sharded offline GeoNames index before packaging. The GeoNames index is split into 256 deterministic gzip shards and only query-relevant shards are loaded, with an eight-shard cache. Optional 1-arc-minute regional DEM packs can be loaded at close zoom, checksum-verified, stitched into a bounded GPU texture and feathered into the global fallback; no regional pack is bundled by default.
- Geographic vector tile subdivision and regional OSM detail packs; current global vector overlays are loaded by zoom threshold, not by geographic tile.
- Regional pack installation/management, true per-tile GPU LOD and geographic vector tiles; the current regional DEM runtime loads one selected pack as a bounded texture.
- Real administrative boundaries and scale-dependent label placement.
- Cartographic validation and local/regional navigation acceptance; the current interaction intentionally remains spherical rather than switching to a flat projection.
- Desktop icon exclusion has a native opt-in Windows Shell implementation with an undo journal. It is not yet release-accepted: Auto Arrange must be OFF, and Explorer recovery, mixed-DPI/multi-monitor, right-click, drag/drop and file operations require real-device verification.
- Explorer restart recovery and multi-monitor validation.
- Update/uninstall lifecycle, settings migration/versioning, and signed release.
- Independent curriculum/source verification and expansion of Shanghai-specific content across all listed subjects.
- Automated build, GPU profiling, and real-device compatibility tests.

See [Product specification](docs/PRODUCT_SPEC.md), [phase acceptance matrix](docs/PHASE_COMPLETION_MATRIX.md), [open-source research notes](docs/REFERENCE_RESEARCH.md), [geographic data provenance](docs/GEODATA_SOURCES.md), and [Windows icon exclusion design](docs/WINDOWS_ICON_EXCLUSION.md).