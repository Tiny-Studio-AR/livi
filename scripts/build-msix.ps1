# Arma el paquete MSIX para Microsoft Store.
# Uso: powershell -File scripts/build-msix.ps1 [-Register]
# Necesita el Windows SDK (makeappx y makepri). La Store firma el paquete al publicarlo.
# -Register instala la carpeta armada como app de prueba (pide el modo desarrollador de Windows).
# Se saca con: Get-AppxPackage TinyStudioAR.Livi | Remove-AppxPackage

param([switch]$Register)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$tauri = Join-Path $root 'src-tauri'
$out = Join-Path $tauri 'target\msix'
$layout = Join-Path $out 'layout'

$sdk = Get-ChildItem 'C:\Program Files (x86)\Windows Kits\10\bin' -Directory |
  Where-Object { Test-Path (Join-Path $_.FullName 'x64\makeappx.exe') } |
  Sort-Object Name -Descending | Select-Object -First 1
if (-not $sdk) { throw 'Windows SDK not found (makeappx.exe)' }
$makeappx = Join-Path $sdk.FullName 'x64\makeappx.exe'
$makepri = Join-Path $sdk.FullName 'x64\makepri.exe'

$config = Get-Content (Join-Path $tauri 'tauri.conf.json') -Raw | ConvertFrom-Json
$version = "$($config.version).0"

Push-Location $root
try {
  npm run tauri build -- --no-bundle
  if ($LASTEXITCODE -ne 0) { throw 'tauri build failed' }
  # La DLL de "Comprimir con Livi" en el menú del Explorador.
  cargo build --release --manifest-path src-tauri/Cargo.toml -p livi-shell
  if ($LASTEXITCODE -ne 0) { throw 'livi-shell build failed' }
} finally {
  Pop-Location
}

if (Test-Path $out) { Remove-Item -Recurse -Force $out }
New-Item -ItemType Directory -Force $layout | Out-Null
Copy-Item (Join-Path $tauri 'target\release\livi.exe') $layout
Copy-Item (Join-Path $tauri 'target\release\livi_shell.dll') $layout
Copy-Item (Join-Path $tauri 'store\Assets') (Join-Path $layout 'Assets') -Recurse
Copy-Item (Join-Path $tauri 'store\Strings') (Join-Path $layout 'Strings') -Recurse
$manifest = (Get-Content (Join-Path $tauri 'store\AppxManifest.xml') -Raw).Replace('{VERSION}', $version)
[System.IO.File]::WriteAllText((Join-Path $layout 'AppxManifest.xml'), $manifest, (New-Object System.Text.UTF8Encoding $false))

$priconfig = Join-Path $out 'priconfig.xml'
& $makepri createconfig /cf $priconfig /dq es-AR_en-US /pv 10.0.0 /o | Out-Null
& $makepri new /pr $layout /cf $priconfig /mn (Join-Path $layout 'AppxManifest.xml') /of (Join-Path $layout 'resources.pri') /o | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'makepri failed' }

$package = Join-Path $out "Livi_$($version)_x64.msix"
& $makeappx pack /d $layout /p $package /o | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'makeappx failed' }

Write-Host "MSIX: $package"

if ($Register) {
  Get-AppxPackage TinyStudioAR.Livi | Remove-AppxPackage
  Add-AppxPackage -Register (Join-Path $layout 'AppxManifest.xml')
  Write-Host 'Instalada como app de prueba.'
}
