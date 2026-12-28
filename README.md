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

<p align="center">
  <a href="https://github.com/Tiny-Studio-AR/livi/actions/workflows/ci.yml"><img src="https://github.com/Tiny-Studio-AR/livi/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-0FA968" alt="Apache 2.0"></a>
  <img src="https://img.shields.io/badge/Windows-10%20%7C%2011-16161D" alt="Windows 10 | 11">
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/livi-en-dark.png">
    <img src="docs/screenshots/livi-en-light.png" alt="Livi with six files in the list: each row says what will happen to it, and the column on the right asks what to do and how." width="880">
  </picture>
</p>

## What it does

Drop files, pick what to do, see the result, done. Each file says what will
happen to it before you run anything. New files are saved next to the original,
or in a folder you choose, with what was done in their name (`-compressed`,
`-joined`). The original is never touched.

**Images**

- **Compress** with presets for WhatsApp, email and the web, or just make the
  file lighter and keep everything else. **Adjust** lets you choose format,
  quality and size. Nothing heavier than the original is ever saved.
- **Convert** between JPG, PNG, WebP and AVIF, or turn each image into its own
  PDF.
- **Resize** many at once by their longest side, with ready-made sizes or your
  own.
- Opens JPG, PNG, WebP, AVIF, JFIF, BMP, GIF and TIFF, and HEIC photos from
  phones. HEIC and AVIF open through the Windows image extensions.

**PDF**

- **View.** Double-click a PDF and Livi opens it to read: zoom, search, copy
  text and print. From Tools, go on to edit or compress it.
- **Edit pages.** See the pages, drag to reorder them, rotate one or all of
  them, remove single pages and save a new PDF.
- **Edit text.** Click a line to rewrite it in place, or an empty spot to
  write. What is rewritten is removed from the file, not covered up. Search the
  whole PDF, see the original page, and get a warning before saving if
  something does not fit. Use it only with documents you are allowed to change.
- **Scanned PDFs.** Livi reads the text of pages that are only an image,
  without the internet: search it, copy it or turn it into text.
- **Remove watermark**, the one the PDF stores as such.
- **Join** PDFs and images into one PDF, in the order of the list and with the
  name you choose, or **split** a PDF into one file per page.
- **Compress** by recompressing the photos inside. Text stays sharp.
- **Convert** each page to JPG or PNG, or the text to Markdown.

**Text**

- **PDF or TXT to Markdown,** with headings, lists and paragraphs. Two-column
  pages come out in reading order. If the PDF is scanned, Livi reads the image.

**Tables (CSV)**

- **View.** Double-click a CSV or TSV and it opens as a table, with every value
  in its column and the accents right. Search, select cells and copy them to
  paste into Excel, with hundreds of thousands of rows too.
- **Turn it into Excel, PDF or Markdown.** Codes with leading zeros, phone
  numbers and long numbers stay as they are.

**Everywhere**

- **Before and after.** Every file shows its old and new size, and the total you
  saved.
- **Compress with Livi.** Right click images or PDFs in File Explorer and pick
  Compress with Livi: they get lighter right away, keeping format and size.
- **Open with Livi.** Right click a PDF, an image or a text file in File Explorer,
  then Open with → Livi. If Livi is already open, the files join the list.
- **Your way.** Spanish or English, light or dark. Livi follows Windows unless
  you choose otherwise in Settings.

## Use it from an AI assistant

Livi also works for an assistant such as Claude, through the Model Context
Protocol (MCP). You ask in your own words ("make these photos lighter and join
them into one PDF") and the assistant asks Livi, which does it on your computer
with the same rules as the window: new files, originals untouched, nothing
uploaded. Livi gives the assistant paths and sizes, never the contents of a
file.

Start Livi with `--mcp` from the assistant's settings. In Claude Desktop, in
`claude_desktop_config.json`, with the path where Livi is installed:

```json
{
  "mcpServers": {
    "livi": {
      "command": "C:\\Users\\YOU\\AppData\\Local\\Livi\\livi.exe",
      "args": ["--mcp"]
    }
  }
}
```

In Claude Code:

```
claude mcp add livi -- "%LOCALAPPDATA%\Livi\livi.exe" --mcp
```

| Tool             | What it does                                                                                        |
| ---------------- | --------------------------------------------------------------------------------------------------- |
| `list_files`     | Says which files Livi can open, their kind, size and pages.                                         |
| `compress_files` | Makes images and PDFs lighter.                                                                      |
| `convert_files`  | Images to another format or to PDF; PDFs to images, Markdown or one PDF per page; text to Markdown. |
| `resize_images`  | Makes images smaller by their longest side.                                                         |
| `join_into_pdf`  | Joins PDFs and images into one PDF.                                                                 |
| `edit_pdf_pages` | Saves a new PDF with the pages reordered, rotated or removed.                                       |

This works with the version installed from GitHub. The Microsoft Store version
cannot be started by another program yet.

## Privacy

Livi works offline. It has no accounts, analytics or telemetry, and your files
never leave your computer. The only connection it makes is the GitHub version
checking for updates. See the [privacy policy](PRIVACY.md) and
[SECURITY.md](SECURITY.md).

## Install

<a href="https://apps.microsoft.com/detail/9N1MKNQWK5LB"><img src="https://get.microsoft.com/images/en%20dark.svg" alt="Get it from Microsoft Store" height="56"></a>

- **Microsoft Store (recommended).** Installs without warnings and updates
  itself.
- **Installer from GitHub.** Download `Livi_x.y.z_x64-setup.exe` from
  [Releases](https://github.com/Tiny-Studio-AR/livi/releases/latest). It is not
  signed, so Windows may warn the first time: choose **More info** and then
  **Run anyway**. Livi checks for new versions when it opens and asks before
  updating.

Each release publishes a `SHA256SUMS.txt`. To check that the installer is the
original, compare its value with what PowerShell gives:

```powershell
Get-FileHash .\Livi_0.1.0_x64-setup.exe
```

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
thumbnails and page images come from the PDF reader built into Windows. The
interface follows atomic design in `src/ui`, and the window lives in
`src/windows`.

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
