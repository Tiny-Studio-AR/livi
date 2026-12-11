<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/livi-logo-dark.svg">
    <img src="assets/brand/livi-logo-light.svg" alt="Livi" height="56">
  </picture>
</p>

<p align="center">
  PDF e imágenes en tu propia compu. No se sube nada. Libre y de código abierto.<br>
  <a href="README.md">Read in English</a>
</p>

## Qué hace

Arrastrás archivos, elegís qué hacer, ves el resultado y listo. Todo se guarda
al lado del original, con lo que se le hizo en el nombre (`-comprimido`,
`-unido`). El original no se toca nunca.

**Imágenes**

- **Comprimir** con preajustes para WhatsApp, mail y la web, o solo bajarles el
  peso sin cambiar nada más. Con **Ajustar** elegís formato, calidad y tamaño.
  Nunca se guarda algo más pesado que el original.
- **Convertir** entre JPG, PNG, WebP y AVIF.
- **Cambiar el tamaño** de muchas a la vez según su lado mayor, con medidas
  listas o una a medida.
- Abre JPG, PNG, WebP, AVIF, JFIF, BMP, GIF y TIFF, y las fotos HEIC del
  celular. HEIC y AVIF se abren con las extensiones de imagen de Windows.

**PDF**

- **Páginas.** Ver las páginas, arrastrarlas para ordenarlas, girar una o
  todas, sacar páginas sueltas y guardar un PDF nuevo.
- **Juntar** PDF e imágenes en un solo PDF, en el orden de la lista y con el
  nombre que elijas, o
  **separar** un PDF en un archivo por página.
- **Comprimir** recomprimiendo las fotos de adentro. El texto queda nítido.
- **Convertir** cada página a JPG o PNG, o el texto a Markdown.

**Texto**

- **PDF o TXT a Markdown,** con títulos, listas y párrafos. Las páginas en dos
  columnas salen en orden de lectura. Un PDF escaneado no tiene texto que leer.

**En todo**

- **Antes y después.** Cada archivo muestra su peso viejo y el nuevo, y el total
  que ahorraste.
- **Comprimir con Livi.** Clic derecho sobre imágenes o PDF en el Explorador y
  Comprimir con Livi: se achican enseguida, con el mismo formato y tamaño.
- **Abrir con Livi.** Clic derecho sobre un PDF, una imagen o un texto en el
  Explorador, Abrir con → Livi. Si Livi ya está abierta, los archivos se suman a
  la lista.
- **Claro y oscuro.** Sigue a Windows.

## Privacidad

Livi funciona sin internet. No tiene cuentas, analíticas ni telemetría, y tus
archivos no salen de tu compu. La única conexión que hace es la de la versión de
GitHub para buscar actualizaciones. Ver la
[política de privacidad](PRIVACY.es.md) y [SECURITY.md](SECURITY.md).

## Instalar

Livi va a estar en Microsoft Store y en
[Releases](https://github.com/Tiny-Studio-AR/livi/releases).

### Requisitos mínimos

- Windows 10 versión 2004 (compilación 19041) o posterior, o Windows 11, de
  64 bits (x64).
- WebView2, que ya viene con Windows 11. En Windows 10, el instalador de
  GitHub lo descarga si falta.
- 4 GB de memoria. Livi usa unos 400 MB abierta y más mientras trabaja con
  muchas fotos grandes a la vez.
- 20 MB de disco. El instalador pesa unos 7 MB.
- Pantalla de 1280 × 720 o más.
- Para abrir fotos HEIC y AVIF: las extensiones de imagen HEIF, de video HEVC
  y de video AV1, que se instalan desde Microsoft Store.

## Compilar

Hace falta Node.js 24, Rust (estable) y los
[requisitos de Tauri](https://tauri.app/start/prerequisites/) para Windows.

```sh
npm install
npm run tauri dev
```

Pruebas del motor:

```sh
cargo test --manifest-path src-tauri/Cargo.toml
```

Íconos, imágenes de la Store y del instalador, después de cambiar el logo:

```powershell
powershell -File scripts/brand-assets.ps1
```

El paquete de Microsoft Store (necesita el Windows SDK):

```powershell
powershell -File scripts/build-msix.ps1
```

El proyecto es Tauri 2 con React y TypeScript. El motor (imágenes, PDF,
Markdown, tareas, archivos abiertos desde el Explorador) está en `src-tauri/src`.
Las miniaturas y las imágenes de páginas salen del lector de PDF que trae Windows. La interfaz sigue
atomic design en `src/ui`, y la ventana está en `src/windows`.

## Contribuir

Issues y pull requests son bienvenidos. Leé [CONTRIBUTING.md](CONTRIBUTING.md)
antes.

## Licencia

Livi se publica con la [licencia Apache 2.0](LICENSE). Si lo redistribuís o
construís sobre él, mantené el archivo [NOTICE](NOTICE) con el crédito a Tiny
Studio. El nombre y el logo no forman parte de la licencia, ver
[TRADEMARKS.md](TRADEMARKS.md).

---

Diseñado y desarrollado por [Tiny Studio](https://tinystudioar.com), estudio de
diseño y desarrollo de Argentina.
