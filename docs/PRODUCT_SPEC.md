# A World in a Grain（一沙一世界） — Product and interaction specification

## Product premise
A quiet, persistent Windows desktop companion for observing the world through a living globe and brief cross-disciplinary knowledge moments. The product name is inspired by William Blake's line “To see a world in a grain of sand.” Love of Humanity remains the project's humanistic principle, rather than the user-facing software title. The globe is a distinct 3D object placed visually on the wallpaper plane, with a restrained soft contact shadow. The wallpaper itself remains a flat background; do not simulate a monitor, physical desk, pedestal, or room.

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
- Do not replace Explorer or alter native file operations. The globe's exclusion zone for desktop icons is a separate Windows-shell integration task and must be implemented/tested without breaking drag/drop, context menus, or file operations.
- Defer automatic knowledge during full-screen presentations/video and during active user interaction.
- Normal desktop mode remains quiet; immersive mode is optional and explicit.

## Performance principles
- Use Rust where profiling or Windows integration demonstrates a benefit: GPU/render scheduling, heavy geographic preprocessing, and native desktop/system integration.
- Do not force ordinary UI, configuration, or content authoring into Rust without a measurable reason.
- Pause or reduce rendering when hidden, occluded, or idle; cap pixel ratio and frame rate for integrated graphics.
- Rust is not assumed to make GPU rendering faster by itself; shader design, data layout, draw calls, and workload determine performance.

## Current prototype status
The current Three.js prototype demonstrates a procedural relief globe, a blue-white contour wallpaper, basic topic scheduling, and a first-pass sphere-to-flat-mesh morph. It is not yet a production map: real coastlines, elevation datasets, administrative boundaries, robust map projection/camera framing, Windows tray lifecycle, desktop icon exclusion, full-screen detection, configuration UI, and curriculum verification remain to be implemented and tested.