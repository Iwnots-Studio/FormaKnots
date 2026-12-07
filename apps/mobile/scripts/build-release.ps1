param(
  [string]$Version = "0.2.10",
  [switch]$SkipFrontendBuild
)

$ErrorActionPreference = "Stop"
$mobileDir = Split-Path -Parent $PSScriptRoot
$repoRoot = Split-Path -Parent (Split-Path -Parent $mobileDir)
$releaseDir = Join-Path $repoRoot "releases\v$Version"

$env:JAVA_HOME = if ($env:JAVA_HOME) { $env:JAVA_HOME } else { "C:\Android\jdk-21" }
$env:ANDROID_HOME = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { "C:\Android\sdk" }
$env:ANDROID_SDK_ROOT = $env:ANDROID_HOME

$keystoreDir = Join-Path $mobileDir "keystore"
$keystorePath = Join-Path $keystoreDir "formaknot-release.jks"
$keystorePropsPath = Join-Path $keystoreDir "keystore.properties"

if (-not $env:FORMAKNOT_KEYSTORE_PATH -and -not (Test-Path $keystorePropsPath)) {
  Write-Host "[FormaKnot Mobile Release] Creating local gitignored release keystore in apps/mobile/keystore/..."
  New-Item -ItemType Directory -Force -Path $keystoreDir | Out-Null
  $keytool = Join-Path $env:JAVA_HOME "bin\keytool.exe"
  if (-not (Test-Path $keytool)) {
    throw "keytool.exe not found at $keytool"
  }
  $generatedPass = -join ((48..57) + (65..90) + (97..122) | Get-Random -Count 24 | ForEach-Object { [char]$_ })
  & $keytool -genkeypair `
    -v `
    -keystore $keystorePath `
    -storetype PKCS12 `
    -alias formaknot-release `
    -keyalg RSA `
    -keysize 2048 `
    -validity 10950 `
    -storepass $generatedPass `
    -keypass $generatedPass `
    -dname "CN=FormaKnot Release, OU=IWNOTS, O=Innovative Web and Network Oriented Technology Studio, C=ID"
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

  @(
    "storeFile=formaknot-release.jks"
    "storePassword=$generatedPass"
    "keyAlias=formaknot-release"
    "keyPassword=$generatedPass"
  ) | Set-Content -Encoding ASCII -Path $keystorePropsPath
}

Set-Location $mobileDir
if (-not $SkipFrontendBuild) {
  npm run build:frontend
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

npx cap sync android
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Set-Location (Join-Path $mobileDir "android")
& .\gradlew.bat clean assembleRelease bundleRelease --no-daemon
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$apkSource = Join-Path $mobileDir "android\app\build\outputs\apk\release\app-release.apk"
$aabSource = Join-Path $mobileDir "android\app\build\outputs\bundle\release\app-release.aab"

if (-not (Test-Path $apkSource)) {
  throw "Expected release APK missing at $apkSource (ensure signingConfig is active or inspect build/outputs/apk/release)"
}

$apksigner = Get-ChildItem (Join-Path $env:ANDROID_HOME "build-tools") -Filter "apksigner.bat" -Recurse | Sort-Object FullName -Descending | Select-Object -First 1
if ($apksigner) {
  Write-Host "[FormaKnot Mobile Release] Verifying APK signature via $($apksigner.FullName)..."
  & $apksigner.FullName verify --verbose $apkSource
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

New-Item -ItemType Directory -Force -Path $releaseDir | Out-Null
$apkDest = Join-Path $releaseDir "FormaKnot-v$Version-android-release.apk"
$aabDest = Join-Path $releaseDir "FormaKnot-v$Version-android-release.aab"
Copy-Item $apkSource $apkDest -Force
if (Test-Path $aabSource) {
  Copy-Item $aabSource $aabDest -Force
}

Write-Host "[FormaKnot Mobile Release] Staged signed APK -> $apkDest"
if (Test-Path $aabDest) {
  Write-Host "[FormaKnot Mobile Release] Staged signed AAB -> $aabDest"
}
