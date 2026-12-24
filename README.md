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
- Blue-white globe material with contours derived only from measured NOAA ETOPO elevation; missing elevation data disables contours rather than drawing synthetic ones.
- Bundled Natural Earth country boundaries, rendered on the globe and morphed with the map surface.
- Persisted preferences for automatic knowledge, display interval, card duration, reduced motion, Windows launch-at-sign-in, map projection/layers, and opt-in desktop icon exclusion.
- Runtime validation of the knowledge catalogue and unit tests for validation/scheduler behavior.
- Idle/reduced-motion render throttling.
- Experimental sphere-to-flat-map morph remains legacy prototype code and is not the target zoom interaction.
- Subject-balanced sample knowledge scheduler.

Not yet production-complete:
- Windows CI generates and verifies the NOAA ETOPO texture and Natural Earth 1:10m vector layers before packaging. Local builds must generate these assets first. Multiresolution terrain tiles, close-zoom LOD and the Google Earth-style spherical camera approach remain unimplemented.
- Higher-resolution coastline and administrative boundary layers.
- Real coastline and land/water geometry.
- Real administrative boundaries and scale-dependent label placement.
- Cartographically correct projection and local map navigation.
- Desktop icon exclusion has a native opt-in Windows Shell implementation with an undo journal. It is not yet release-accepted: Auto Arrange must be OFF, and Explorer recovery, mixed-DPI/multi-monitor, right-click, drag/drop and file operations require real-device verification.
- Explorer restart recovery and multi-monitor validation.
- Update/uninstall lifecycle, settings migration/versioning, and signed release.
- Independent curriculum/source verification and expansion of Shanghai-specific content across all listed subjects.
- Automated build, GPU profiling, and real-device compatibility tests.

See [Product specification](docs/PRODUCT_SPEC.md), [phase acceptance matrix](docs/PHASE_COMPLETION_MATRIX.md), [open-source research notes](docs/REFERENCE_RESEARCH.md), [geographic data provenance](docs/GEODATA_SOURCES.md), and [Windows icon exclusion design](docs/WINDOWS_ICON_EXCLUSION.md).