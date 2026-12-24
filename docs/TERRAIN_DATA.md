# Real Earth elevation data

## Selected source

Use NOAA NCEI **ETOPO 2022 Ice Surface**, a seamless global topography + bathymetry model. It is a real gridded elevation dataset, not a satellite image. The source provides 15 arc-second tiles and global 30/60 arc-second products. For this application, create a compact 5-arc-minute global base grid (4320 × 2160 samples) from the 15-arc-second source tiles using area-averaging. The resulting raw runtime payload is 18,662,400 bytes (about 17.8 MiB) as unsigned 16-bit samples. This is a deliberate low-frequency offline base; local higher-resolution tiles can be added later.

Official source and citation:
- NOAA NCEI ETOPO Global Relief Model: https://www.ncei.noaa.gov/products/etopo-global-relief-model
- Dataset metadata: https://www.ncei.noaa.gov/access/metadata/landing-page/bin/iso?id=gov.noaa.ngdc.mgg.dem%3Aetopo_2022
- DOI: https://doi.org/10.25921/fd45-gt74
- The ETOPO 2022 user guide states global coverage, WGS84 coordinates, 15 arc-second source tiles, and free use for private, academic, and commercial purposes. Retain NOAA attribution in distributed builds.

## Runtime encoding

File expected by the renderer: `public/data/earth-dem-5min.u16`.

- Dimensions: 4320 × 2160, equirectangular, longitude -180°..180°, latitude +90°..-90°.
- One little-endian unsigned 16-bit integer per sample.
- Decode elevation in meters as `sample / 65535 * 20000 - 11000`.
- The renderer uses a 7× visual relief exaggeration for the global overview. This changes appearance only, not stored elevations.
- Texture filtering is linear; longitude wraps, latitude clamps.
- If the file is absent or invalid, the renderer explicitly retains a procedural preview and logs the reason. It must not label that preview as real terrain.

## Preparing the compact file

1. Download the NOAA ETOPO 2022 Ice Surface 15-arc-second GeoTIFF tiles from the official NCEI ETOPO page.
2. Mosaic/reproject to a global EPSG:4326 grid, longitude -180..180 and latitude 90..-90.
3. Resample to exactly 4320 × 2160 with area averaging (GDAL `average` resampling, not nearest-neighbor).
4. Clamp elevations to [-11000, 9000] m and quantize linearly to uint16:
   `round((elevation + 11000) / 20000 * 65535)`.
5. Encode the 4320 × 2160 GeoTIFF with the repository helper: `python scripts/encode-dem.py etopo_5min.tif public/data/earth-dem-5min.u16`. The helper checks CRS, bounds, dimensions, NoData, and exact byte count, then writes little-endian uint16 in north-to-south, west-to-east row order.
6. Verify byte size is exactly 18,662,400 and inspect known features (Himalaya, Andes, Mid-Atlantic Ridge, Mariana Trench, Greenland/Antarctica).

Example GDAL workflow (run outside the app; source files are not bundled):
```bash
gdalbuildvrt -resolution highest etopo.vrt ./etopo_tiles/*.tif
gdalwarp -overwrite -t_srs EPSG:4326 -te -180 -90 180 90 -ts 4320 2160 -r average -dstnodata -11000 etopo.vrt etopo_5min.tif
python scripts/encode-dem.py etopo_5min.tif public/data/earth-dem-5min.u16
```
Check byte order with `gdal_translate -of ENVI -ot UInt16 -co INTERLEAVE=BSQ` and validate output dimensions/byte count before renaming to `earth-dem-5min.u16`. The final runtime format is intentionally a tiny raw texture rather than GeoTIFF/NetCDF, so the desktop app needs no GIS runtime dependency.

## Important limitation

The renderer integration can load the prepared real-data file, but the data binary is not committed to Git. Until `public/data/earth-dem-5min.u16` is generated and installed, the app remains on its clearly identified procedural fallback. This repository change does not claim that the real dataset has already been downloaded or bundled.
