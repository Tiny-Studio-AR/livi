<p align="center">
  <img src="assets/brand/livi-symbol.svg" alt="Livi" height="56">
</p>

<p align="center">
  PDF and images on your own computer. Nothing is uploaded. Free and open source.<br>
  <a href="README.es.md">Leer en español</a>
</p>

## What it does

Drop files, pick what to do, see the size before and after, done. The result is
saved next to the original with `-livi` in its name. The original is never
touched.

- **Compress images.** Presets for WhatsApp, email and the web, or just make the
  file lighter and keep everything else.
- **Convert images** between JPG, PNG, WebP and AVIF.
- **Resize many at once** by their longest side.
- **Before and after.** Every file shows its old and new size, and the total you
  saved.
- **Open with Livi.** Right click a PDF, an image or a text file in File Explorer,
  then Open with → Livi. If Livi is already open, the files join the list.
- **Light and dark.** Follows Windows.

On the way: merge, split, rotate and reorder PDF pages, images to PDF and PDF to
images, and PDF or text to Markdown.

## Privacy

Livi works offline. It has no accounts, analytics or telemetry, and your files
never leave your computer. The only connection it makes is the GitHub version
checking for updates. See [SECURITY.md](SECURITY.md).

## Install

Livi is coming to Microsoft Store and to
[Releases](https://github.com/Tiny-Studio-AR/livi/releases). It targets
Windows 10 and 11.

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

The Microsoft Store package (needs the Windows SDK):

```powershell
powershell -File scripts/build-msix.ps1
```

The project is Tauri 2 with React and TypeScript. The engine (images, jobs,
files opened from Explorer) lives in `src-tauri/src`. The interface follows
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
