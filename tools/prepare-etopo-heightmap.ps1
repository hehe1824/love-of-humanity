param(
  [string]$InputGeoTiff = "",
  [string]$OutputBinary = (Join-Path $PSScriptRoot "..\public\terrain\etopo-height-u16.bin")
)

$ErrorActionPreference = "Stop"
$pythonScript = Join-Path $PSScriptRoot "prepare-etopo-heightmap.py"
$arguments = @($pythonScript, "--output", [System.IO.Path]::GetFullPath($OutputBinary))
if (-not [string]::IsNullOrWhiteSpace($InputGeoTiff)) {
  $arguments += @("--input", [System.IO.Path]::GetFullPath($InputGeoTiff))
}
& python @arguments
if ($LASTEXITCODE -ne 0) {
  throw "ETOPO preparation failed with exit code $LASTEXITCODE."
}
