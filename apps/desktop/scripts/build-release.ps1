param(
  [string]$Version = "0.2.10",
  [switch]$RebuildSidecar,
  [switch]$SkipTauriBuild
)

$ErrorActionPreference = "Stop"
$desktopDir = Split-Path -Parent $PSScriptRoot
$repoRoot = Split-Path -Parent (Split-Path -Parent $desktopDir)
$backendDir = Join-Path $repoRoot "backend"
$releaseDir = Join-Path $repoRoot "releases\v$Version"

if ($RebuildSidecar) {
  Write-Host "[FormaKnot Desktop Release] Building Python FastAPI + FFmpeg PyInstaller sidecar..."
  Set-Location $backendDir
  $py = Join-Path $backendDir ".venv\Scripts\python.exe"
  if (-not (Test-Path $py)) { $py = "python" }
  & $py (Join-Path $backendDir "scripts\build_sidecar.py")
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

if (-not $SkipTauriBuild) {
  Write-Host "[FormaKnot Desktop Release] Running Tauri v2 release + NSIS bundler..."
  & (Join-Path $PSScriptRoot "build-windows.ps1")
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

New-Item -ItemType Directory -Force -Path $releaseDir | Out-Null

$nsisSource = Join-Path $desktopDir "src-tauri\target\release\bundle\nsis\FormaKnot_${Version}_x64-setup.exe"
$desktopExe = Join-Path $desktopDir "src-tauri\target\release\formaknot-desktop.exe"
$workerExe = Join-Path $desktopDir "src-tauri\target\release\formaknot-worker.exe"
if (-not (Test-Path $workerExe)) {
  $workerExe = Join-Path $desktopDir "src-tauri\binaries\formaknot-worker-x86_64-pc-windows-msvc.exe"
}

if (-not (Test-Path $nsisSource)) {
  throw "NSIS installer not found at $nsisSource"
}
if (-not (Test-Path $desktopExe)) {
  throw "Desktop binary not found at $desktopExe"
}
if (-not (Test-Path $workerExe)) {
  throw "Sidecar binary not found at $workerExe"
}

$nsisDest = Join-Path $releaseDir "FormaKnot-v${Version}-windows-x64-setup.exe"
Copy-Item $nsisSource $nsisDest -Force

$portableStage = Join-Path $releaseDir "_portable_stage"
if (Test-Path $portableStage) { Remove-Item $portableStage -Recurse -Force }
New-Item -ItemType Directory -Force -Path $portableStage | Out-Null
Copy-Item $desktopExe (Join-Path $portableStage "FormaKnot.exe") -Force
Copy-Item $workerExe (Join-Path $portableStage "formaknot-worker.exe") -Force

$portableReadme = @"
FormaKnot by IWNOTS v$Version (Portable Windows x64)
======================================================

1. Keep FormaKnot.exe and formaknot-worker.exe in the same folder.
2. Double-click FormaKnot.exe to start.
3. Requires Microsoft Edge WebView2 Runtime (preinstalled on Windows 11 and modern Windows 10).
   Or use FormaKnot-v$Version-windows-x64-setup.exe to auto-configure WebView2, Start Menu shortcuts, and file associations.
"@
Set-Content -Encoding UTF8 -Path (Join-Path $portableStage "README-PORTABLE.txt") -Value $portableReadme

$portableZip = Join-Path $releaseDir "FormaKnot-v${Version}-windows-x64-portable.zip"
if (Test-Path $portableZip) { Remove-Item $portableZip -Force }
Compress-Archive -Path (Join-Path $portableStage "*") -DestinationPath $portableZip -CompressionLevel Optimal
Remove-Item $portableStage -Recurse -Force

Write-Host "[FormaKnot Desktop Release] Staged NSIS Setup -> $nsisDest"
Write-Host "[FormaKnot Desktop Release] Staged Portable ZIP -> $portableZip"
