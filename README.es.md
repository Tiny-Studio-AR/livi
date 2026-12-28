<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/livi-logo-dark.svg">
    <img src="assets/brand/livi-logo-light.svg" alt="Livi" height="56">
  </picture>
</p>

<p align="center">
  PDF e imágenes en tu propia computadora. No se sube nada. Libre y de código abierto.<br>
  <a href="README.md">Read in English</a>
</p>

<p align="center">
  <a href="https://github.com/Tiny-Studio-AR/livi/actions/workflows/ci.yml"><img src="https://github.com/Tiny-Studio-AR/livi/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-0FA968" alt="Apache 2.0"></a>
  <img src="https://img.shields.io/badge/Windows-10%20%7C%2011-16161D" alt="Windows 10 | 11">
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/livi-es-dark.png">
    <img src="docs/screenshots/livi-es-light.png" alt="Livi con seis archivos en la lista: cada fila dice qué le va a pasar y la columna de la derecha pregunta qué hacer y cómo." width="880">
  </picture>
</p>

## Qué hace

Arrastrás archivos, elegís qué hacer, ves el resultado y listo. Cada archivo
dice qué le va a pasar antes de que hagas nada. Lo nuevo se guarda al lado del
original, o en la carpeta que elijas, con lo que se le hizo en el nombre
(`-comprimido`, `-unido`). El original no se toca nunca.

**Imágenes**

- **Comprimir** con preajustes para WhatsApp, mail y la web, o solo bajarles el
  peso sin cambiar nada más. Con **Ajustar** elegís formato, calidad y tamaño.
  Nunca se guarda algo más pesado que el original.
- **Convertir** entre JPG, PNG, WebP y AVIF, o pasar cada imagen a su propio
  PDF.
- **Cambiar el tamaño** de muchas a la vez según su lado mayor, con medidas
  listas o una a medida.
- Abre JPG, PNG, WebP, AVIF, JFIF, BMP, GIF y TIFF, y las fotos HEIC del
  celular. HEIC y AVIF se abren con las extensiones de imagen de Windows.

**PDF**

- **Ver.** Doble clic en un PDF y Livi lo abre para leerlo: zoom, buscar,
  copiar texto e imprimir. Desde Herramientas se pasa a editarlo o comprimirlo.
- **Editar páginas.** Ver las páginas, arrastrarlas para ordenarlas, girar una
  o todas, sacar páginas sueltas y guardar un PDF nuevo.
- **Editar texto.** Clic en una línea para reescribirla en el mismo lugar, o en
  un lugar vacío para escribir. Lo reescrito sale del archivo, no queda tapado.
  Buscar en todo el PDF, ver la página original y un aviso antes de guardar si
  algo no entra. Usalo solo con documentos que te corresponda modificar.
- **PDF escaneados.** Livi lee el texto de las páginas que son solo imagen, sin
  internet: se puede buscar, copiar o pasar a texto.
- **Quitar marca de agua**, la que el PDF guarda como tal.
- **Juntar** PDF e imágenes en un solo PDF, en el orden de la lista y con el
  nombre que elijas, o **separar** un PDF en un archivo por página.
- **Comprimir** recomprimiendo las fotos de adentro. El texto queda nítido.
- **Convertir** cada página a JPG o PNG, o el texto a Markdown.

**Texto**

- **PDF o TXT a Markdown,** con títulos, listas y párrafos. Las páginas en dos
  columnas salen en orden de lectura. Si el PDF es escaneado, Livi lee la imagen.

**Tablas (CSV)**

- **Ver.** Doble clic en un CSV o TSV y se abre como tabla, con cada dato en su
  columna y los acentos bien. Buscar, elegir celdas y copiarlas para pegar en
  Excel, también con cientos de miles de filas.
- **Pasar a Excel, PDF o Markdown.** Los códigos con ceros adelante, los
  teléfonos y los números largos quedan como están.

**En todo**

- **Antes y después.** Cada archivo muestra su peso viejo y el nuevo, y el total
  que ahorraste.
- **Comprimir con Livi.** Clic derecho sobre imágenes o PDF en el Explorador y
  Comprimir con Livi: se achican enseguida, con el mismo formato y tamaño.
- **Abrir con Livi.** Clic derecho sobre un PDF, una imagen o un texto en el
  Explorador, Abrir con → Livi. Si Livi ya está abierta, los archivos se suman a
  la lista.
- **A tu manera.** En español o en inglés, claro u oscuro. Livi sigue a
  Windows salvo que elijas otra cosa en Configuración.

## Usarlo desde un asistente de IA

Livi también trabaja para un asistente como Claude, por el Model Context
Protocol (MCP). Pedís con tus palabras ("achicá estas fotos y juntalas en un
PDF") y el asistente se lo pide a Livi, que lo hace en tu computadora con las mismas
reglas que la ventana: archivos nuevos, originales sin tocar y nada que se
suba. Livi le pasa al asistente rutas y pesos, nunca el contenido de un
archivo.

Livi se abre con `--mcp` desde la configuración del asistente. En Claude
Desktop, en `claude_desktop_config.json`, con la ruta donde está instalado:

```json
{
  "mcpServers": {
    "livi": {
      "command": "C:\\Users\\VOS\\AppData\\Local\\Livi\\livi.exe",
      "args": ["--mcp"]
    }
  }
}
```

En Claude Code:

```
claude mcp add livi -- "%LOCALAPPDATA%\Livi\livi.exe" --mcp
```

| Herramienta      | Qué hace                                                                                             |
| ---------------- | ---------------------------------------------------------------------------------------------------- |
| `list_files`     | Dice qué archivos puede abrir Livi, de qué tipo son, cuánto pesan y cuántas páginas tienen.          |
| `compress_files` | Baja el peso de imágenes y PDF.                                                                      |
| `convert_files`  | Imágenes a otro formato o a PDF; PDF a imágenes, a Markdown o a un PDF por página; texto a Markdown. |
| `resize_images`  | Achica imágenes según su lado mayor.                                                                 |
| `join_into_pdf`  | Junta PDF e imágenes en un solo PDF.                                                                 |
| `edit_pdf_pages` | Guarda un PDF nuevo con las páginas reordenadas, giradas o quitadas.                                 |

Funciona con la versión que se instala desde GitHub. La de Microsoft Store
todavía no se puede abrir desde otro programa.

## Privacidad

Livi funciona sin internet. No tiene cuentas, analíticas ni telemetría, y tus
archivos no salen de tu computadora. La única conexión que hace es la de la versión de
GitHub para buscar actualizaciones. Ver la
[política de privacidad](PRIVACY.es.md) y [SECURITY.md](SECURITY.md).

## Instalar

<a href="https://apps.microsoft.com/detail/9N1MKNQWK5LB"><img src="https://get.microsoft.com/images/es%20dark.svg" alt="Descargar desde Microsoft Store" height="56"></a>

- **Microsoft Store (recomendada).** Se instala sin avisos y se actualiza sola.
- **Instalador de GitHub.** Bajá `Livi_x.y.z_x64-setup.exe` desde
  [Releases](https://github.com/Tiny-Studio-AR/livi/releases/latest). No está
  firmado, así que Windows puede avisar la primera vez: tocá **Más
  información** y después **Ejecutar de todas formas**. Livi busca versiones
  nuevas al abrirse y pregunta antes de actualizar.

Cada versión publica un `SHA256SUMS.txt`. Para comprobar que el instalador es
el original, compará su valor con el que da PowerShell:

```powershell
Get-FileHash .\Livi_0.1.0_x64-setup.exe
```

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
