<p align="center">
  <img src="assets/brand/livi-symbol.svg" alt="Livi" height="56">
</p>

<p align="center">
  PDF e imágenes en tu propia compu. No se sube nada. Libre y de código abierto.<br>
  <a href="README.md">Read in English</a>
</p>

## Qué hace

Arrastrás archivos, elegís qué hacer, ves el peso antes y después, y listo. El
resultado se guarda al lado del original con `-livi` en el nombre. El original
no se toca nunca.

- **Comprimir imágenes.** Preajustes para WhatsApp, mail y la web, o solo
  bajarles el peso sin cambiar nada más.
- **Convertir imágenes** entre JPG, PNG, WebP y AVIF.
- **Cambiar el tamaño de muchas a la vez** según su lado mayor.
- **Antes y después.** Cada archivo muestra su peso viejo y el nuevo, y el total
  que ahorraste.
- **Abrir con Livi.** Clic derecho sobre un PDF, una imagen o un texto en el
  Explorador, Abrir con → Livi. Si Livi ya está abierta, los archivos se suman a
  la lista.
- **Claro y oscuro.** Sigue a Windows.

En camino: unir, separar, rotar y reordenar páginas de PDF, imágenes a PDF y PDF
a imágenes, y PDF o texto a Markdown.

## Privacidad

Livi funciona sin internet. No tiene cuentas, analíticas ni telemetría, y tus
archivos no salen de tu compu. La única conexión que hace es la de la versión de
GitHub para buscar actualizaciones. Ver [SECURITY.md](SECURITY.md).

## Instalar

Livi va a estar en Microsoft Store y en
[Releases](https://github.com/Tiny-Studio-AR/livi/releases). Funciona en
Windows 10 y 11.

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

El paquete de Microsoft Store (necesita el Windows SDK):

```powershell
powershell -File scripts/build-msix.ps1
```

El proyecto es Tauri 2 con React y TypeScript. El motor (imágenes, tareas,
archivos abiertos desde el Explorador) está en `src-tauri/src`. La interfaz sigue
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
