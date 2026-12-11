<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/livi-logo-dark.svg">
    <img src="assets/brand/livi-logo-light.svg" alt="Livi" height="56">
  </picture>
</p>

<p align="center">
  PDF and images on your own computer. Nothing is uploaded. Free and open source.<br>
  <a href="README.es.md">Leer en español</a>
</p>

## What it does

Drop files, pick what to do, see the result, done. Everything is saved next to
the original, with what was done in its name (`-compressed`, `-joined`). The
original is never touched.

**Images**

- **Compress** with presets for WhatsApp, email and the web, or just make the
  file lighter and keep everything else. **Adjust** lets you choose format,
  quality and size. Nothing heavier than the original is ever saved.
- **Convert** between JPG, PNG, WebP and AVIF.
- **Resize** many at once by their longest side, with ready-made sizes or your
  own.
- Opens JPG, PNG, WebP, AVIF, JFIF, BMP, GIF and TIFF, and HEIC photos from
  phones. HEIC and AVIF open through the Windows image extensions.

**PDF**

- **Pages.** See the pages, drag to reorder them, rotate one or all of them,
  remove single pages and save a new PDF.
- **Join** PDFs and images into one PDF, in the order of the list and with the
  name you choose, or
  **split** a PDF into one file per page.
- **Compress** by recompressing the photos inside. Text stays sharp.
- **Convert** each page to JPG or PNG, or the text to Markdown.

**Text**

- **PDF or TXT to Markdown,** with headings, lists and paragraphs. Two-column
  pages come out in reading order. A scanned PDF has no text to read.

**Everywhere**

- **Before and after.** Every file shows its old and new size, and the total you
  saved.
- **Compress with Livi.** Right click images or PDFs in File Explorer and pick
  Compress with Livi: they get lighter right away, keeping format and size.
- **Open with Livi.** Right click a PDF, an image or a text file in File Explorer,
  then Open with → Livi. If Livi is already open, the files join the list.
- **Light and dark.** Follows Windows.

## Privacy

Livi works offline. It has no accounts, analytics or telemetry, and your files
never leave your computer. The only connection it makes is the GitHub version
checking for updates. See the [privacy policy](PRIVACY.md) and
[SECURITY.md](SECURITY.md).

## Install

Livi is coming to Microsoft Store and to
[Releases](https://github.com/Tiny-Studio-AR/livi/releases).

### Minimum requirements

- Windows 10 version 2004 (build 19041) or later, or Windows 11, 64-bit (x64).
- WebView2, which ships with Windows 11. On Windows 10 the installer from
  GitHub downloads it when it is missing.
- 4 GB of memory. Livi uses about 400 MB while open and more while it works on
  many large photos at once.
- 20 MB of disk space. The installer is about 7 MB.
- A 1280 × 720 screen or larger.
- To open HEIC and AVIF photos: the HEIF Image, HEVC Video and AV1 Video
  extensions, installed from Microsoft Store.

## Build from source

You need Node.js 24, Rust (stable) and the
[Tauri prerequisites](https://tauri.app/start/prerequisites/) for Windows.

```sh
npm install
npm run tauri dev
```

Engine tests:

```sh
cargo test --manifest-path src-tauri/Cargo.toml
```

Icons, Store images and installer images, after changing the logo:

```powershell
powershell -File scripts/brand-assets.ps1
```

The Microsoft Store package (needs the Windows SDK):

```powershell
powershell -File scripts/build-msix.ps1
```

The project is Tauri 2 with React and TypeScript. The engine (images, PDF,
Markdown, jobs, files opened from Explorer) lives in `src-tauri/src`. PDF
thumbnails and page images come from the PDF reader built into Windows. The interface follows
atomic design in `src/ui`, and the window lives in `src/windows`.

## Contributing

Issues and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md)
first.

## License

Livi is released under the [Apache 2.0 license](LICENSE). If you redistribute it
or build on it, keep the [NOTICE](NOTICE) file with the credit to Tiny Studio.
The name and logo are not part of the license, see [TRADEMARKS.md](TRADEMARKS.md).

---

Designed and developed by [Tiny Studio](https://tinystudioar.com), a design and
development studio from Argentina.
