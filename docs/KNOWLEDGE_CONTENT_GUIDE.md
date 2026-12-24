# Shanghai High-School Knowledge Content Guide

## Purpose

Knowledge cards are curriculum-oriented prompts for curiosity and retrieval, not a replacement for textbooks or a claim of official exam prediction. Content should be concise enough for a desktop knowledge moment, but sufficiently precise to support later exploration.

## Subject priorities

Content is being expanded across literature, geography and history. Literature cards use short excerpts and clearly classified place relationships. Geography cards explain spatial patterns and physical or human processes. History cards connect chronology, causation, institutions, social change and historical geography, and should resolve to map geometry when a meaningful real-world location or route exists. Keep each card concise enough for a desktop knowledge moment while preserving causal explanation.

1. World literature across languages and eras: Chinese and translated literature, poetry, novels, drama, essays, letters, diaries, travel writing, and other literary forms. Do not restrict quotations to poetry or to Chinese-language works. Preserve the original language where useful and provide a concise, clearly identified translation when needed.
2. Geography: landforms and tectonics; atmospheric circulation and climate; rivers, watersheds and ocean currents; ecosystems and environmental change; population, cities, resources and regional development. Explain processes and spatial relationships rather than offering isolated place trivia.
3. History: Chinese and world history across ancient, medieval, early-modern and modern periods; events, people, institutions, routes, battle regions, capitals, trade networks, revolutions, industrialization and changes in political geography.
4. Other Shanghai high-school subjects can be expanded after these priorities have adequate coverage.

## Required content fields

- `id`: stable kebab-case identifier.
- `subject`: one of the supported Shanghai high-school subjects.
- `title`, `body`, `context`: concise, factual, non-generic learning content.
- `tags`: retrieval and display keywords.
- `examTags`: optional skills/concepts, not unsupported claims about exam frequency.
- `sourceNotes`: sources used to verify curriculum framing or factual claims.
- `mapQuery`: optional lookup phrase for the offline gazetteer.
- `location`: optional human-readable fallback. Do not force a coordinate onto abstract concepts.

## Geography content rules

- Each geography card should explain a process, pattern, interaction or regional contrast, not merely define a place.
- Prefer geometries that match the phenomenon: points for genuinely point-like sites, lines for rivers/rifts/currents/ranges, and polygons for broad regions or basins.
- Every hand-authored line or polygon must be labelled as schematic when it is not derived from a verified GIS dataset. Never imply that teaching outlines are surveyed boundaries or live observations.
- Explain multi-factor causation where appropriate. Avoid single-cause simplifications for climate, ecosystems, hazards and regional development.
- Preserve scale: a basin, climate zone or mountain system must not be represented as one exact point. Camera focus is only a navigation anchor.
- Add sourceNotes naming the authoritative agencies, scientific institutions or reference works used for verification. Treat starter records as provisional until checked against the current Shanghai curriculum and textbook edition.

## Literary place-link rules

- Each literature card should show a short quotation/excerpt first, then a concise explanation.
- Every mapped literary record must state the relationship: depicted place, composition place, narrative setting, traditional association, or journey/route. The collection should represent multiple literary cultures and genres, not only Chinese poetry.
- Prefer a strongly evidenced real place over a loose symbolic association. Do not force-map a line whose location is generic or uncertain. Fictional settings must be labelled as fictional; real-world inspirations, memorial sites, author residences, and composition locations must not be conflated.
- Distinguish the author's writing location from the place depicted in the work.
- Mark traditional identifications and disputed sites as such; do not present them as proven exact locations. For translated works, retain the original wording and identify the translation/source when known; avoid silently presenting a modern translation as the author's original text.
- Render Point/MultiPoint markers, LineString/MultiLineString routes, and Polygon/MultiPolygon regions directly on the globe; do not reduce a route or region to a point marker.

## History content rules

- Build balanced Chinese and world-history coverage; do not let a single dynasty, country, revolution or war dominate the collection.
- Each record should connect chronology with historical context and explain causes, processes and consequences. Avoid reducing complex change to a single cause or a single heroic individual.
- Distinguish long-term structural conditions, immediate triggers and later consequences. For wars and revolutions, do not equate a triggering event with the full cause.
- Treat routes and networks as changing systems. Silk Road branches, canal alignments, maritime voyages and military movements varied by period and actor; schematic lines must be labelled as approximate.
- Map events to defensible sites or regions. A city marker is a navigation anchor, not a claim that the whole event occurred at one point.
- Preserve historical names alongside modern place names where useful (for example, Petrograd / Saint Petersburg); avoid projecting modern borders and administrative units backward without explanation.
- Include exclusions and limitations where they materially change interpretation (for example, the restricted citizenship of ancient Athens, or the multiple routes of the Long March).
- SourceNotes should identify museums, archives, heritage institutions or scholarly references used for verification. Curriculum alignment remains provisional until checked against the current Shanghai course standards and textbook edition.

## Geospatial rules

- Use GeoJSON-compatible geometry types with WGS 84 longitude/latitude order.
- Point: a genuinely point-like location (monument, city anchor, named site).
- LineString/MultiLineString: rivers, ocean currents, mountain/rift axes, routes.
- Polygon/MultiPolygon: regions, basins, historical areas, climate/ecological zones.
- Historical events may resolve to multiple separately named sites; preserve start location, major nodes, affected region, and route as distinct concepts.
- A camera focus is only a navigation anchor. It must never be mistaken for the complete geometry.
- Approximate teaching geometry must be labelled as schematic. Do not present hand-drawn bounds as surveyed boundaries.
- Where historical geography is disputed, retain uncertainty in the content and avoid false precision.
- Literary place references must distinguish composition location, depicted setting, later memorial site, and historical event site. In particular, Huangzhou Red Cliff in Su Shi's literary context must not be conflated with the Three Kingdoms Battle of Red Cliffs.

## Editorial and verification rules

- Prefer Shanghai curriculum documents, current textbooks, education-research materials, museums, archives, gazetteers, official geographic agencies, and peer-reviewed research.
- Keep source provenance with the record. Do not silently turn model knowledge into a cited fact.
- Separate curriculum-derived framing from external historical/geographical enrichment.
- Check names, chronology, coordinates, geometry direction, and coordinate order.
- Do not invent a precise event coordinate when evidence only supports a region.
- Treat starter content as provisional until reviewed against the current Shanghai textbook edition and course requirements.

## Current implementation boundary

The offline search index resolves aliases to one or more GeoJSON-compatible features and supplies a representative camera focus. The globe renders point markers, great-circle route tubes with endpoints, and subdivided translucent region fills with boundaries. These overlays share the sphere-to-flat transition. The gazetteer remains alias-based rather than a general natural-language search engine.


## Visible route and region overlays

- Map geometry is not merely an index: Point/MultiPoint markers, LineString/MultiLineString routes, and Polygon/MultiPolygon regions should render on the globe surface.
- Routes use sampled great-circle segments and distinguish their endpoints; route descriptions must state when a path is schematic rather than a surveyed historical itinerary.
- Areas use a restrained translucent fill plus a visible boundary so the underlying relief remains legible.
- Overlays share the globe's sphere-to-flat transition uniform so they remain registered during zoom transitions.
- Multi-location features render all included points or route/area parts, while camera focus remains a separate representative location.
- Geometry must be disposed when cards change or the globe is destroyed; do not accumulate meshes/materials during automatic rotation.
