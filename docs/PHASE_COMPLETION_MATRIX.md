# Phase completion matrix

Last updated: 2026-12-25

This matrix separates implemented code from evidence required for release. A phase is not complete merely because a component exists or a pull request has been created.

| Phase | Current state | Implemented foundation | Remaining acceptance gate |
|---|---|---|---|
| 0 — Repository baseline and CI | IMPLEMENTED / CURRENT-HEAD CI PENDING | Windows workflow generates npm/Cargo lockfiles, performs blocking npm audit, runs offline-data builders and validators, frontend tests/build, Rust formatting/Clippy, NSIS/MSI packaging and artifact upload | Green workflow for the latest integration head; commit/review generated lockfiles; verify installers on Windows |
| 1 — Windows desktop layer and tray | PARTIAL | Tauri wallpaper-layer attachment, tray actions, visibility lifecycle, occlusion handling, serialized toggle, cleanup and opt-in transactional Explorer icon exclusion with undo journal | Real Windows tests for Auto Arrange, mixed DPI, multi-monitor, Explorer restart, sleep/wake, forced exit, drag/drop, selection, context menus and file operations |
| 2 — Visual baseline | PARTIAL | Blue-white sculptural relief globe, contour shading, contact shadow, low-chrome UI, search and settings surfaces | Compare against final user reference images; verify multiple aspect ratios, GPU tiers, label density, lighting and close-zoom appearance |
| 3 — Global terrain and map data | PARTIAL | NOAA ETOPO 2022 global 5-arc-minute DEM texture; optional 1-arc-minute regional builder plus runtime single-region GPU texture loading, SHA-256 checks, shared-edge stitching and feathered global fallback; Natural Earth coastline, boundaries, unified water, transport and settlement layers; 256-shard offline GeoNames index with query-driven loading and an eight-shard LRU cache; zoom/visibility-triggered vector loading | No regional pack bundled by default; real GPU/edge tests, regional pack installation/management, true geographic vector tiles, cartographic checks at poles/date line, label collision and package-size/performance review |
| 4 — Spherical zoom and local focus | PROTOTYPE | Globe remains spherical at every scale; exponential globe/camera scaling, drag/focus navigation and no sphere-to-flat projection morph | Verify close-zoom camera stability, polar/dateline behavior, focus accuracy and visual continuity on target Windows hardware |
| 5 — Knowledge and scheduling | PARTIAL | Subject-balanced scheduler, cooldown, temporary presentation cleanup, validation and visible provenance/verification status | Verify each item against current Shanghai curriculum/textbooks; add source URLs/edition/page, review workflow and a substantially larger catalogue |
| 6 — Settings, installation and maintenance | PARTIAL | Persistent settings with migrations, auto moments, interval/duration, reduced motion, unified map-layer visibility, autostart and opt-in icon exclusion; NSIS/MSI workflow | Complete migration/recovery tests, signed release, update/uninstall behavior and clean-machine install verification |
| 7 — Final verification | NOT COMPLETE | Unit tests for catalogue, scheduler, regional DEM selection and data validation; strict CI workflow | Latest-head CI success, Windows install/runtime matrix, multi-display/DPI/GPU profiling, Explorer safety and release checklist |

## Non-negotiable release gates

1. Do not label desktop icon exclusion release-ready until Windows tests prove it does not damage Explorer drag/drop, selection, context menus, icon layout persistence or recovery.
2. Do not call procedural shader noise "real elevation".
3. Do not call Natural Earth 10m or global 5-arc-minute DEM data survey-grade, cadastral, building-level or street-navigation detail.
4. Do not call starter curriculum records verified merely because a curriculum standard is named in a source field.
5. Do not call regional LOD production-ready until a real pack has been loaded and its GPU sampling, edge blend, poles/date line and memory limits have been verified on target hardware.
6. Do not claim CI success is a substitute for real Windows device testing.
