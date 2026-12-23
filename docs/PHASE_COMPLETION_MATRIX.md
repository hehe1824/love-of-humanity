# Phase completion matrix

Last updated: 2026-12-24

This document distinguishes code landed from evidence required for release. A phase is not complete merely because a component exists.

| Phase | Current state | Landed in this implementation branch | Remaining acceptance gate |
|---|---|---|---|
| 0 — Repository baseline and CI | IMPLEMENTED / CI PENDING | Windows workflow generates npm/Cargo lockfiles, runs typecheck + unit tests + production build, builds NSIS/MSI, uploads installers and lockfiles | Successful current-head Windows run; commit generated lockfiles; verify installers on Windows |
| 1 — Windows desktop layer and tray | PARTIAL | Tauri wallpaper-layer integration, tray actions, primary-monitor attach/re-attach, occlusion handling, serialized visibility switch, hide/detach cleanup | Opt-in transactional icon exclusion implemented in code; Auto Arrange must be OFF; multi-monitor, DPI, Explorer restart, sleep/wake and file operations need real Windows verification |
| 2 — Visual baseline | PARTIAL | Blue-white relief shader, contour wallpaper, soft contact shadow, low-chrome presentation, settings surface | Compare against the user's final reference image; test multiple aspect ratios and GPU tiers; refine sculptural terrain geometry |
| 3 — Global terrain and map data | PARTIAL | Bundled Natural Earth 1:110m country boundaries, no runtime network requirement, provenance/limits documented, NOAA ETOPO 2022 selected, GDAL heightmap preparation and optional shader integration added; generated texture not yet bundled | Measured elevation/bathymetry DEM, 50m/10m geometry, tile/LOD pipeline, administrative boundaries and licensing review |
| 4 — Globe-to-map transition | PROTOTYPE | Shader morph from spherical UV surface to a 2:1 equirectangular-like plane; country boundaries use the same blend | Cartographic validation, stable camera framing, polar/dateline handling, progressive map detail and local map interaction |
| 5 — Knowledge and scheduling | PARTIAL | 20 starter records across nine subjects, subject-balanced cooldown scheduler, catalogue validation, configurable interval/duration, visible provenance/verification status on cards | Verify each item against current Shanghai curriculum/textbooks; add source URLs/edition/page, review workflow and substantially larger catalogue |
| 6 — Settings, installation and maintenance | PARTIAL | Persistent settings for auto moments, interval, card duration and reduced motion; NSIS/MSI build workflow | Complete settings, migration/versioning, signed release, update/uninstall and recovery tests |
| 7 — Final verification | NOT COMPLETE | Unit tests for catalogue validation and scheduler; CI check command | Current-head CI success, Windows install/runtime matrix, multi-display/DPI/GPU/performance tests, shell safety and release checklist |

## Non-negotiable release gates

1. Do not claim desktop icon avoidance until it is implemented and proven not to damage Explorer drag/drop, selection, context menus, or icon layout persistence.
2. Do not call procedural shader noise "real elevation".
3. Do not call the 1:110m Natural Earth layer a detailed map.
4. Do not call starter curriculum records verified merely because a curriculum standard is named in the source field.
5. Do not call CI success a substitute for a Windows device test.
