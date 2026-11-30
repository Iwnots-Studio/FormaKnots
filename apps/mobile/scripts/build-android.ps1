$ErrorActionPreference = "Stop"
$mobileDir = Split-Path -Parent $PSScriptRoot
$env:JAVA_HOME = "C:\Android\jdk-21"
$env:ANDROID_HOME = "C:\Android\sdk"
$env:ANDROID_SDK_ROOT = "C:\Android\sdk"

Set-Location $mobileDir
npm run build:frontend
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

npx cap sync
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Set-Location (Join-Path $mobileDir "android")
& .\gradlew.bat assembleDebug --no-daemon
exit $LASTEXITCODE
