param(
  [string]$InputGeoTiff = "",
  [string]$OutputBinary = (Join-Path $PSScriptRoot "..\public\terrain\etopo-height-u16.bin"),
  [int]$Width = 4096,
  [int]$Height = 2048
)

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
$sourceUrl = "https://www.ngdc.noaa.gov/mgg/global/relief/ETOPO2022/data/60s/60s_surface_elev_gtif/ETOPO_2022_v1_60s_N90W180_surface.tif"

if ($Width -lt 512 -or $Height -lt 256 -or ($Width % 2) -ne 0 -or ($Height % 2) -ne 0) {
  throw "Texture dimensions must be even and at least 512 x 256."
}

if ([string]::IsNullOrWhiteSpace($InputGeoTiff)) {
  $InputGeoTiff = Join-Path $env:TEMP "ETOPO_2022_v1_60s_N90W180_surface.tif"
  if (-not (Test-Path $InputGeoTiff)) {
    Write-Host "Downloading official NOAA ETOPO 2022 60-arc-second global relief (approximately 444 MB)..."
    Invoke-WebRequest -Uri $sourceUrl -OutFile $InputGeoTiff
  }
}

$inputPath = (Resolve-Path $InputGeoTiff).Path
$gdalWarp = Get-Command gdalwarp -ErrorAction SilentlyContinue
$gdalTranslate = Get-Command gdal_translate -ErrorAction SilentlyContinue
if (-not $gdalWarp -or -not $gdalTranslate) {
  throw "GDAL is required. Install GDAL and ensure gdalwarp/gdal_translate are on PATH."
}

$outputPath = [System.IO.Path]::GetFullPath($OutputBinary)
$outputDirectory = Split-Path -Parent $outputPath
New-Item -ItemType Directory -Force -Path $outputDirectory | Out-Null
$tempVrt = Join-Path $env:TEMP "loh-etopo-$Width-$Height.vrt"
$tempBinary = Join-Path $env:TEMP "loh-etopo-$Width-$Height.bin"
$tempHeader = "$tempBinary.hdr"

& gdalwarp -overwrite -t_srs EPSG:4326 -te -180 -90 180 90 -ts $Width $Height -r cubic -ot Float32 -dstnodata -99999 -of VRT $inputPath $tempVrt
if ($LASTEXITCODE -ne 0) { throw "gdalwarp failed with exit code $LASTEXITCODE" }

& gdal_translate -of ENVI -ot UInt16 -scale -11000 9000 0 65535 $tempVrt $tempBinary
if ($LASTEXITCODE -ne 0) { throw "gdal_translate failed with exit code $LASTEXITCODE" }

$expectedBytes = [int64]$Width * [int64]$Height * 2
$actualBytes = (Get-Item $tempBinary).Length
if ($actualBytes -ne $expectedBytes) {
  throw "Unexpected ENVI binary length: expected $expectedBytes bytes, got $actualBytes."
}

Move-Item -Force $tempBinary $outputPath
if (Test-Path $tempHeader) { Remove-Item -Force $tempHeader }
if (Test-Path $tempVrt) { Remove-Item -Force $tempVrt }

$metadata = @{
  source = "NOAA NCEI ETOPO 2022"
  doi = "10.25921/fd45-gt74"
  sourceResolution = "60 arc-seconds"
  sourceUrl = $sourceUrl
  width = $Width
  height = $Height
  format = "UInt16 little-endian raw"
  byteLength = $expectedBytes
  longitudeExtent = @(-180, 180)
  latitudeExtent = @(-90, 90)
  encoding = @{ minimumElevationMetres = -11000; maximumElevationMetres = 9000; minimumCode = 0; maximumCode = 65535 }
  resampling = "cubic"
  verticalReference = "ETOPO 2022 EGM2008"
  generatedUtc = [DateTime]::UtcNow.ToString("o")
}
$metadataPath = [System.IO.Path]::ChangeExtension($outputPath, ".json")
$metadata | ConvertTo-Json -Depth 6 | Set-Content -Encoding utf8 $metadataPath

Write-Host "Created $outputPath ($actualBytes bytes)"
Write-Host "Created $metadataPath"
Write-Host "NOAA source: $sourceUrl"
