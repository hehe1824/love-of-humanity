# Love of Humanity — Product and interaction specification

## Product premise
A quiet, persistent Windows desktop companion. The globe is a distinct 3D object placed visually on the wallpaper plane, with a restrained soft contact shadow. The wallpaper itself remains a flat background; do not simulate a monitor, physical desk, pedestal, or room.

## Visual direction
- The globe and terrain use blue and white as the dominant palette: snow white, ice blue, pale cartographic blue, slate blue, and restrained deep blue for depth.
- The desktop wallpaper keeps broad, flowing contour bands in a related blue-white palette.
- The globe is a minimal sculptural relief, not a photorealistic satellite Earth or conventional classroom globe.
- Terrain shading and decorative contour lines are integrated into the same surface language. Contours are expressive and decorative, not survey-grade elevation claims.
- The globe has only a soft ambient/contact shadow around its lower perimeter. No halo, ring, pedestal, simulated tabletop, or horizon.
- Avoid pink/peach as dominant globe colors, strong navy oceans, clouds, satellite textures, neon, HUD framing, dense labels, and excessive UI chrome.
- Typography is editorial, restrained, and hierarchical. Folia is a reference for typography and motion only, not for copying its brand identity.

## Spherical navigation and scale-dependent detail
- The globe remains spherical at every zoom level. Do not morph it into a plane or switch to a flat projection; zooming closer is the map interaction.
- Use exponential globe/camera scaling so the camera approaches the surface without passing through it. Dragging and focus navigation remain available at close zoom.
- The compact global NOAA ETOPO 2022 5-arc-minute DEM is the fallback relief source. Optional 1-arc-minute regional packs are loaded into a bounded GPU texture at close zoom when installed; no regional pack is bundled by default, and real GPU/edge testing remains an acceptance gate.
- Oceans, lakes, and major river centerlines share one blue water visibility layer. Coastlines are a separate vector stroke. Small waterways are deliberately omitted from the global base.
- Reveal denser vector context only as zoom increases. The current implementation loads dense global overlays by zoom threshold; geographic vector tiling remains future work.
- Topic coordinates orient the spherical globe approximately; the product does not claim building-level, survey-grade, or turn-by-turn precision.
- When a knowledge moment ends, remove all labels and annotations and restore the clean globe state without a persistent trail or marker.

## Knowledge moments
- Knowledge covers Shanghai high-school subjects, not geography alone.
- A scheduler uses subject balance and recent-item cooldown to avoid repetitive sequences.
- Each moment is temporary: orient, reveal concise title/explanation/context, then cleanly restore the neutral state.
- Starter content is illustrative and must be checked against current Shanghai curriculum and textbooks before being treated as authoritative.

## Desktop and tray behavior
- The everyday application is managed from the Windows notification-area/system-tray icon.
- The visual globe surface can be shown or hidden independently of the process; closing a settings surface must not terminate the background process.
- Tray actions should include show/hide, pause/resume, next knowledge, settings, immersive mode, and exit.
- Preferences persist across restarts: automatic knowledge enablement, interval, presentation duration, reduced-motion preference, unified map-layer visibility, launch-at-sign-in, and optional desktop icon exclusion.
- Do not replace Explorer or alter native file operations. The globe's exclusion zone is a separate opt-in Windows-shell integration implemented with a transactional icon-position journal. It remains unaccepted until tests prove that drag/drop, context menus, file operations, Explorer recovery and layout persistence remain safe.
- Defer automatic knowledge during full-screen presentations/video and during active user interaction.
- Normal desktop mode remains quiet; immersive mode is optional and explicit.

## Performance principles
- Use Rust where profiling or Windows integration demonstrates a benefit: GPU/render scheduling, heavy geographic preprocessing, and native desktop/system integration.
- Do not force ordinary UI, configuration, or content authoring into Rust without a measurable reason.
- Pause or reduce rendering when hidden, occluded, or idle; cap pixel ratio and frame rate for integrated graphics.
- Rust is not assumed to make GPU rendering faster by itself; shader design, data layout, draw calls, and workload determine performance.

## Current prototype status
The current Three.js prototype demonstrates a spherical blue-white relief globe, NOAA ETOPO 2022 global 5-arc-minute elevation loading with a neutral no-data fallback, optional close-zoom 1-arc-minute regional DEM texture loading, a unified ocean/lake/major-river water layer, separate coastline vectors, zoom-triggered global overlays, and a sharded offline GeoNames search index. The Tauri shell includes tray controls, wallpaper-layer attachment, persistent settings, scheduling, and an opt-in Windows Shell icon-exclusion transaction. This is not yet a production map or release-certified desktop app: no regional pack is bundled by default, geographic vector tiles and regional pack management are incomplete, and Windows multi-monitor/mixed-DPI behavior, Explorer recovery, file operations, GPU seams and curriculum/source verification remain acceptance gates.
