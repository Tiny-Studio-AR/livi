# Regenera lo que sale de la marca: íconos, assets de la Store e imágenes del
# instalador. Correr después de cambiar assets/brand/*.svg (ver docs/MARCA_*.md).
#   powershell -File scripts/brand-assets.ps1
# -KeepIcons: no regenera los PNG grandes, solo arma lo demás a partir de ellos.
param([switch]$KeepIcons)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$root = Split-Path $PSScriptRoot -Parent
$icons = Join-Path $root 'src-tauri\icons'
$store = Join-Path $root 'src-tauri\store\Assets'
$installer = Join-Path $root 'src-tauri\installer'
$temp = Join-Path ([IO.Path]::GetTempPath()) "livi-brand-$PID"

Push-Location $root
try {
    # 1. Íconos desde el símbolo grande.
    if (-not $KeepIcons) {
        npx tauri icon assets/brand/livi-symbol.svg | Out-Null
    }
    Remove-Item (Join-Path $icons 'android'), (Join-Path $icons 'ios') -Recurse -Force -ErrorAction SilentlyContinue

    # 2. Debajo de 24 px va el dibujo simplificado: sus capas reemplazan las del .ico.
    npx tauri icon assets/brand/livi-symbol-16.svg -o $temp | Out-Null
    function Read-IcoLayers([string]$path) {
        $bytes = [IO.File]::ReadAllBytes($path)
        $count = [BitConverter]::ToUInt16($bytes, 4)
        foreach ($i in 0..($count - 1)) {
            $entry = 6 + 16 * $i
            $width = if ($bytes[$entry] -eq 0) { 256 } else { $bytes[$entry] }
            $size = [BitConverter]::ToUInt32($bytes, $entry + 8)
            $offset = [BitConverter]::ToUInt32($bytes, $entry + 12)
            [pscustomobject]@{ Width = $width; Entry = $bytes[$entry..($entry + 7)]; Data = $bytes[$offset..($offset + $size - 1)] }
        }
    }
    $small = Read-IcoLayers (Join-Path $temp 'icon.ico') | Where-Object { $_.Width -lt 32 }
    $large = Read-IcoLayers (Join-Path $icons 'icon.ico') | Where-Object { $_.Width -ge 32 }
    $layers = @($small) + @($large) | Sort-Object Width
    $out = New-Object IO.MemoryStream
    $writer = New-Object IO.BinaryWriter($out)
    $writer.Write([uint16]0); $writer.Write([uint16]1); $writer.Write([uint16]$layers.Count)
    $offset = 6 + 16 * $layers.Count
    foreach ($layer in $layers) {
        $writer.Write([byte[]]$layer.Entry)
        $writer.Write([uint32]$layer.Data.Length)
        $writer.Write([uint32]$offset)
        $offset += $layer.Data.Length
    }
    foreach ($layer in $layers) { $writer.Write([byte[]]$layer.Data) }
    [IO.File]::WriteAllBytes((Join-Path $icons 'icon.ico'), $out.ToArray())

    # 3. Store: los mismos PNG que genera Tauri, más los tamaños de la barra de
    # tareas (16 a 48 px). Sin ellos Windows achica el de 44 y se empasta.
    New-Item -ItemType Directory -Force $store | Out-Null
    foreach ($name in 'Square150x150Logo.png', 'Square44x44Logo.png', 'StoreLogo.png') {
        Copy-Item (Join-Path $icons $name) (Join-Path $store $name) -Force
    }
    foreach ($layer in $layers | Where-Object { $_.Width -le 48 }) {
        foreach ($suffix in "targetsize-$($layer.Width)", "targetsize-$($layer.Width)_altform-unplated") {
            [IO.File]::WriteAllBytes((Join-Path $store "Square44x44Logo.$suffix.png"), [byte[]]$layer.Data)
        }
    }

    # 3b. Los archivos que se abren con Livi llevan un documento con la marca, no el
    # ícono de la app: así se distingue un PDF de la app misma.
    npx tauri icon assets/brand/livi-file.svg -o "$temp-file" | Out-Null
    Copy-Item (Join-Path "$temp-file" 'icon.ico') (Join-Path $icons 'livi-file.ico') -Force
    Copy-Item (Join-Path "$temp-file" 'Square44x44Logo.png') (Join-Path $store 'FileLogo.png') -Force
    foreach ($layer in Read-IcoLayers (Join-Path "$temp-file" 'icon.ico')) {
        [IO.File]::WriteAllBytes((Join-Path $store "FileLogo.targetsize-$($layer.Width).png"), [byte[]]$layer.Data)
    }

    # 4. Instalador (NSIS): barra lateral oscura y encabezado claro, como Captu.
    New-Item -ItemType Directory -Force $installer | Out-Null
    $symbol = [System.Drawing.Image]::FromFile((Join-Path $icons '128x128@2x.png'))
    function New-Canvas([int]$w, [int]$h, [string]$hex) {
        $bitmap = New-Object System.Drawing.Bitmap $w, $h, ([System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
        $g = [System.Drawing.Graphics]::FromImage($bitmap)
        $g.SmoothingMode = 'HighQuality'; $g.InterpolationMode = 'HighQualityBicubic'
        $g.PixelOffsetMode = 'HighQuality'; $g.TextRenderingHint = 'AntiAliasGridFit'
        $g.Clear([System.Drawing.ColorTranslator]::FromHtml($hex))
        return $bitmap, $g
    }

    $sidebar, $g = New-Canvas 164 314 '#16161D'
    $g.DrawImage($symbol, 22, 28, 48, 48)
    $font = New-Object System.Drawing.Font('Arial', 15, [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
    $g.DrawString('Livi', $font, [System.Drawing.Brushes]::White, 19, 86)
    $line = New-Object System.Drawing.Pen([System.Drawing.ColorTranslator]::FromHtml('#2A2A31'))
    $g.DrawLine($line, 22, 267, 142, 267)
    $small = New-Object System.Drawing.Font('Arial', 10, [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
    $muted = New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml('#85858E'))
    $g.DrawString('Tiny Studio', $small, $muted, 20, 279)
    $sidebar.Save((Join-Path $installer 'sidebar.bmp'), [System.Drawing.Imaging.ImageFormat]::Bmp)

    $header, $g = New-Canvas 150 57 '#FFFFFF'
    $g.DrawImage($symbol, 104, 11, 34, 34)
    $header.Save((Join-Path $installer 'header.bmp'), [System.Drawing.Imaging.ImageFormat]::Bmp)
    $symbol.Dispose()

    Write-Output 'Listo: íconos, Store e instalador.'
}
finally {
    Remove-Item $temp -Recurse -Force -ErrorAction SilentlyContinue
    Pop-Location
}
