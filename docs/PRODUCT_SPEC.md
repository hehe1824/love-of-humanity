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

## Globe and map transition
- The globe remains the primary desktop visual and rotates slowly while idle.
- Zoom is not merely camera magnification: it must transition continuously from a spherical surface to a flat, stylized map.
- The map uses the same blue-white relief, contour, and typography system as the globe.
- At closer scales, reveal finer relief and contour detail, then low-contrast administrative boundaries by scale (province clearer, city/county subtler).
- Topic coordinates orient the globe/map approximately; the product does not claim building-level or survey-grade precision.
- On completion, reverse the transition, remove all labels and annotations, and return to the clean rotating globe with no persistent trail or marker.

## Knowledge moments
- Knowledge covers Shanghai high-school subjects, not geography alone.
- A scheduler uses subject balance and recent-item cooldown to avoid repetitive sequences.
- Each moment is temporary: orient, reveal concise title/explanation/context, then cleanly restore the neutral state.
- Starter content is illustrative and must be checked against current Shanghai curriculum and textbooks before being treated as authoritative.

## Desktop and tray behavior
- The everyday application is managed from the Windows notification-area/system-tray icon.
- The visual globe surface can be shown or hidden independently of the process; closing a settings surface must not terminate the background process.
- Tray actions should include show/hide, pause/resume, next knowledge, settings, immersive mode, and exit.
- Preferences persist across restarts: automatic knowledge enablement, interval, presentation duration, reduced-motion preference, map projection/layers, launch-at-sign-in, and optional desktop icon exclusion.
- Do not replace Explorer or alter native file operations. The globe's exclusion zone is a separate opt-in Windows-shell integration implemented with a transactional icon-position journal. It remains unaccepted until tests prove that drag/drop, context menus, file operations, Explorer recovery and layout persistence remain safe.
- Defer automatic knowledge during full-screen presentations/video and during active user interaction.
- Normal desktop mode remains quiet; immersive mode is optional and explicit.

## Performance principles
- Use Rust where profiling or Windows integration demonstrates a benefit: GPU/render scheduling, heavy geographic preprocessing, and native desktop/system integration.
- Do not force ordinary UI, configuration, or content authoring into Rust without a measurable reason.
- Pause or reduce rendering when hidden, occluded, or idle; cap pixel ratio and frame rate for integrated graphics.
- Rust is not assumed to make GPU rendering faster by itself; shader design, data layout, draw calls, and workload determine performance.

## Current prototype status
The current Three.js prototype demonstrates a procedural relief globe, blue-white contour wallpaper, world-atlas country boundaries, a d3-geo projection engine, generated Natural Earth 1:10m vector layers, an optional NOAA ETOPO height-texture path, topic scheduling, and persisted settings. The Tauri shell includes tray controls, wallpaper-layer attachment and an opt-in Windows Shell icon-exclusion transaction. This is not yet a production map or release-certified desktop app: land/water fill, terrain/vector LOD, cartographic validation, reliable multi-monitor and mixed-DPI behavior, Explorer restart recovery, full-screen acceptance, Windows file-operation testing and curriculum/source verification remain incomplete.
