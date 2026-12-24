# Phase completion matrix

Last updated: 2026-12-24

This document distinguishes code landed from evidence required for release. A phase is not complete merely because a component exists.

| Phase | Current state | Landed in this implementation branch | Remaining acceptance gate |
|---|---|---|---|
| 0 — Repository baseline and CI | IMPLEMENTED / CI PENDING | Windows workflow generates npm/Cargo lockfiles, runs typecheck + unit tests + production build, builds NSIS/MSI, uploads installers and lockfiles | Successful current-head Windows run; commit generated lockfiles; verify installers on Windows |
| 1 — Windows desktop layer and tray | PARTIAL | Tauri wallpaper-layer integration, tray actions, primary-monitor attach/re-attach, occlusion handling, serialized visibility switch, hide/detach cleanup | Opt-in transactional icon exclusion implemented in code; Auto Arrange must be OFF; multi-monitor, DPI, Explorer restart, sleep/wake and file operations need real Windows verification |
| 2 — Visual baseline | PARTIAL | Blue-white relief shader, contour wallpaper, soft contact shadow, low-chrome presentation, settings surface | Compare against the user's final reference image; test multiple aspect ratios and GPU tiers; refine sculptural terrain geometry |
| 3 — Global terrain and map data | PARTIAL | world-atlas 50m country boundaries with lazy 10m detail; build-generated Natural Earth 10m coastline/admin-0/admin-1/rivers/lakes/populated-place vectors; NOAA ETOPO 2022 optional 4096×2048 height texture generated during Windows CI and copied into the installer build | Land/water polygon fill, terrain/vector tile LOD, map label placement, cartographic validation, asset checksums and installer-size/performance review |
| 4 — Globe-to-map transition | PROTOTYPE | Shader morph from spherical UV surface to a selected d3-geo projection; country boundaries and vector layers share the same projection coordinates | Cartographic validation, stable camera framing, polar/dateline handling, progressive map detail and local map interaction |
| 5 — Knowledge and scheduling | PARTIAL | 20 starter records across nine subjects, subject-balanced cooldown scheduler, catalogue validation, configurable interval/duration, visible provenance/verification status on cards | Verify each item against current Shanghai curriculum/textbooks; add source URLs/edition/page, review workflow and substantially larger catalogue |
| 6 — Settings, installation and maintenance | PARTIAL | Persistent v4 settings with v1–v3 migration, auto moments, interval, card duration, reduced motion, map projection/layers, autostart and opt-in icon exclusion; NSIS/MSI build workflow | Complete settings, migration/versioning, signed release, update/uninstall and recovery tests |
| 7 — Final verification | NOT COMPLETE | Unit tests for catalogue validation and scheduler; CI check command | Current-head CI success, Windows install/runtime matrix, multi-display/DPI/GPU/performance tests, shell safety and release checklist |

## Non-negotiable release gates

1. Do not label desktop icon exclusion release-ready until Windows tests prove it does not damage Explorer drag/drop, selection, context menus, icon layout persistence, or recovery.
2. Do not call procedural shader noise "real elevation".
3. Do not call world-atlas 50m or Natural Earth 10m data cadastral, survey-grade, or building-level detail.
4. Do not call starter curriculum records verified merely because a curriculum standard is named in the source field.
5. Do not call CI success a substitute for a Windows device test.
