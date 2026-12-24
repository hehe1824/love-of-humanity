# A World in a Grain（一沙一世界）

*A living atlas of knowledge, inspired by William Blake's “To see a world in a grain of sand.”*

A Windows desktop knowledge companion: a quietly rotating blue-white relief globe, temporary cross-disciplinary learning moments, and a tray-managed desktop presence. The project keeps **Love of Humanity** as its underlying humanistic principle; **A World in a Grain** is the product name.

## Design principles

- The globe is an independent 3D object visually placed on the desktop wallpaper plane, with a soft ambient contact shadow.
- Blue and white dominate the visual language. Terrain relief and decorative contour lines share one material language.
- Zooming should evolve into a flat, stylized local map rather than simply magnifying the globe.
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
- Blue-white procedural relief globe and contour wallpaper.
- Initial sphere-to-flat-mesh morph prototype.
- Subject-balanced sample knowledge scheduler.

Not yet production-complete:
- Real global elevation data and multiresolution terrain tiles.
- Real coastline and land/water geometry.
- Real administrative boundaries and scale-dependent label placement.
- Cartographically correct projection and local map navigation.
- Reliable Windows desktop icon exclusion/placement behavior.
- Explorer restart recovery and multi-monitor validation.
- Settings UI, persisted preferences, startup registration, and robust update/uninstall.
- Verified Shanghai curriculum content across all listed subjects.
- Automated build, GPU profiling, and real-device compatibility tests.

See [Product specification](docs/PRODUCT_SPEC.md) and [open-source research notes](docs/REFERENCE_RESEARCH.md).