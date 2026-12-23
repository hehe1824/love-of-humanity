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


## Selected elevation source for the next terrain stage

The selected global relief source is NOAA NCEI ETOPO 2022, preferably the 60-arc-second global ice-surface GeoTIFF as a compact first integration target. NOAA provides 15-, 30- and 60-arc-second GeoTIFF/NetCDF products. The global model combines land topography and ocean bathymetry; the 2022 release uses EGM2008 vertical referencing. It is freely usable for private, academic and commercial purposes except navigation, and should be cited to NOAA NCEI.

- NOAA landing page: https://www.ncei.noaa.gov/products/etopo-global-relief-model
- 60-arc-second global dataset: https://oceanwatch.pifsc.noaa.gov/erddap/griddap/ETOPO_2022_v1_60s.html
- DOI: https://doi.org/10.25921/fd45-gt74
- User guide: https://www.ngdc.noaa.gov/mgg/global/relief/ETOPO2022/docs/1.2%20ETOPO%202022%20User%20Guide.pdf

The current app does not yet consume ETOPO elevation values. The next integration must resample the global raster into a GPU-friendly height texture or tile pyramid, preserve no-data semantics, and keep source metadata available. The app must not use the 60s global grid for navigation or claim local survey accuracy.


## Runtime integration

When `public/terrain/etopo-height.png` exists, the globe checks for the local asset and loads it as a height texture. The shader uses it for measured relief shading and a restrained radial displacement; otherwise the procedural shader remains the fallback. The preparation script resamples the official 60-arc-second source to 2048×1024 for this first global overview. This is a deliberately compact visualization texture, not a scientific analysis raster.
