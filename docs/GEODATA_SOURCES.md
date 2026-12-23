# Geographic data and attribution

## Global country boundaries

- Package: `world-atlas@2.0.2`
- Data origin: Natural Earth, version 4.1.0
- Bundled asset: `countries-110m.json`
- Geometry: country polygons and shared boundary arcs in TopoJSON, geographic longitude/latitude coordinates
- Intended use: low-resolution global country boundaries on the globe and during the sphere-to-equirectangular transition
- Package license: ISC
- Underlying Natural Earth geographic data: public domain

The 1:110m layer is intentionally a lightweight global overview. It omits small features and is not suitable for local navigation, cadastral boundaries, or claims of precise geographic measurement. The application must not present this layer as a detailed political or administrative map.

## Current data limitations

The globe's shaded relief and contour pattern are still generated procedurally by the shader. They are not measured elevation. The current repository does not yet bundle a global DEM, bathymetry, 50m/10m coastline refinement, provincial/city boundaries, or verified Shanghai curriculum references.

## Sources

- Natural Earth: https://www.naturalearthdata.com/
- world-atlas source and data description: https://github.com/topojson/world-atlas
- world-atlas package: https://www.npmjs.com/package/world-atlas
- TopoJSON client: https://github.com/topojson/topojson-client

The data pipeline is deliberately local/offline at runtime: topology is bundled through npm and included in the application build. No third-party map server is queried while the desktop app is running.
