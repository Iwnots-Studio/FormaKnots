$ErrorActionPreference = "Stop"
$desktopDir = Split-Path -Parent $PSScriptRoot
$vcvars = "C:\Program Files\Microsoft Visual Studio\2022\Community\VC\Auxiliary\Build\vcvars64.bat"

if (Test-Path $vcvars) {
  cmd /c "`"$vcvars`" && cd /d `"$desktopDir`" && npx tauri build --bundles nsis"
  exit $LASTEXITCODE
} else {
  Set-Location $desktopDir
  npx tauri build --bundles nsis
  exit $LASTEXITCODE
}
