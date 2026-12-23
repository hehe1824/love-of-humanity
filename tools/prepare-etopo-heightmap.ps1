param(
  [Parameter(Mandatory = $true)]
  [string]$InputGeoTiff,
  [string]$OutputPng = (Join-Path $PSScriptRoot "..\public\terrain\etopo-height.png")
)

$ErrorActionPreference = "Stop"
$inputPath = (Resolve-Path $InputGeoTiff).Path
$gdalWarp = Get-Command gdalwarp -ErrorAction SilentlyContinue
$gdalTranslate = Get-Command gdal_translate -ErrorAction SilentlyContinue
if (-not $gdalWarp -or -not $gdalTranslate) {
  throw "GDAL is required. Install GDAL and ensure gdalwarp/gdal_translate are on PATH."
}

$outputPath = [System.IO.Path]::GetFullPath($OutputPng)
$outputDirectory = Split-Path -Parent $outputPath
New-Item -ItemType Directory -Force -Path $outputDirectory | Out-Null
$tempVrt = Join-Path $env:TEMP "love-of-humanity-etopo-2048x1024.vrt"

# Resample the measured global elevation raster into a 2:1 equirectangular grid.
& gdalwarp -overwrite -t_srs EPSG:4326 -te -180 -90 180 90 -ts 2048 1024 -r bilinear -dstnodata -99999 -of VRT $inputPath $tempVrt
if ($LASTEXITCODE -ne 0) { throw "gdalwarp failed with exit code $LASTEXITCODE" }

# Encode metres into a normalized 16-bit height texture. The shader maps this
# range back to metres; it must not interpret the normalized values as metres.
& gdal_translate -of PNG -ot UInt16 -scale -11000 9000 0 65535 $tempVrt $outputPath
if ($LASTEXITCODE -ne 0) { throw "gdal_translate failed with exit code $LASTEXITCODE" }

Write-Host "Created $outputPath"
Write-Host "Source: $inputPath"
Write-Host "Height encoding: -11000m => 0, +9000m => 65535"
