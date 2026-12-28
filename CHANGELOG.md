# Changelog

What changes in each version of Livi. The format follows
[Keep a Changelog](https://keepachangelog.com) and versions follow
[Semantic Versioning](https://semver.org).

## 0.1.5 - 2026-12-28

### Tables

- CSV and TSV files open as a table, with the separator and the encoding worked
  out from the file. Search, select cells and copy them to paste into Excel.
- Change format turns a CSV into Excel, PDF or Markdown. A column becomes
  numbers only when every value is one beyond doubt: leading zeros, phone
  numbers and long account numbers stay as text.
- What a format cannot hold is reported, never cut.

### The app

- The result of converting a single file says its name.
- The hint about turning a PDF into text no longer says scanned PDFs give no
  text: they do since 0.1.4.

## 0.1.4 - 2026-12-14

### PDF

- Scanned PDFs: the text of pages that are only an image is read with the text
  recognition built into Windows, without the internet. The viewer can search
  and copy it, and Change format turns a scan into Markdown.
- Invoices and statements whose fonts disguise their letters no longer show
  strange characters: Edit text, search, copy and Markdown read what is shown.
- Remove watermark: takes off the marks the PDF stores as a watermark.

### The app

- Edit text opens with a short guide the first time.
- The rotate buttons in Edit pages have a clearer icon.

## 0.1.3 - 2026-12-14

### PDF

- View a PDF: double-click or Open with opens it to read, with all the pages one
  under the other, zoom and go to a page.
- Select and copy text from the page, search the whole PDF with every result
  marked, and print with the Windows dialog.
- From the viewer, Tools goes to Edit text, Edit pages, Compress or Change
  format with the same PDF. In the list, the eye button opens a PDF to read it.

### The app

- Files opened with Livi show a document icon, not the app icon.

## 0.1.2 - 2026-12-12

### PDF

- Edit text: click a line to rewrite it in place, or an empty spot to write new
  text. Font (Arial, Times or Courier), size, bold and color can be changed, and
  texts can be moved. What is rewritten is removed from the file, not covered.
- Search the whole PDF (Ctrl + F), see the original page, and jump to each page
  with changes.
- Before saving, a warning for text that does not fit and for characters the PDF
  cannot write. Digitally signed PDFs say the signature stops being valid.
- Saved next to the original as `-editado`, which keeps counting instead of
  repeating the suffix.

### The app

- While editing pages or text, What do you want to do? folds into a menu.

### AI assistants

- `read_pdf_text` lists the texts of a page and `edit_pdf_text` rewrites or adds
  text.

## 0.1.1 - 2026-12-11

### The app

- The headings no longer carry 1, 2 and 3, and neither do the steps in How it
  works.
- Settings and How it works sit under the options column, which now reaches the
  bottom of the window. They used to cross its edge.
- Discarding page changes, which cannot be undone, is now a red button.
- A file that fails shows a warning icon, and a damaged image no longer says its
  format is not supported.
- The list header says "6 files", not just "6", and sizes read "1 MB" instead of
  "1.0 MB".
- Keep editing, in the discard dialog, goes back to the pages.
- Undo and Redo sit side by side, and Ctrl + Z for a cleared list is in the help.
- Dialogs dim the window with a flat veil, without blur.
- A file that failed has a Try again button on its row.
- A PDF with page changes that are not saved says so on its row in the list.
- With an empty list, How to use it sits in the same right-hand column the options
  use later, and the logo stays in place.
- With images and PDFs together, the two PDF options share one line and the
  lists tighten in short windows, so everything fits without scrolling.
- The buttons under each page appear when you point at it or reach it with the
  keyboard.
- The update notice can be closed.
- In Spanish, the texts say "computadora" instead of "compu".

## 0.1.0 - 2026-12-11

First version.

### Images

- Compress with presets for WhatsApp, email and the web, or only make the file
  lighter and keep its format and size. Adjust lets you choose the format, the
  quality and the size by hand.
- Convert between JPG, PNG, WebP and AVIF, or turn each image into its own
  one-page PDF.
- Resize many at once by their longest side, with ready-made sizes or your own.
- Open JPG, PNG, WebP, AVIF, JFIF, BMP, GIF and TIFF, and HEIC photos from
  phones. HEIC and AVIF open through the image extensions of Windows; if one is
  missing, the file says which. Formats Livi cannot write come out as PNG or
  JPG.
- Compressing never saves a file heavier than the original: a screenshot that
  would grow as a JPG stays in its own format.
- Compressed JPG, PNG and WebP images keep their color profile.

### PDF

- Join PDFs and images into one PDF, in the order of the list and with the name
  you choose. Each row shows its place in it.
- Phone photos (HEIC, AVIF or a rotated JPG) go into the PDF as photos, not
  uncompressed, so the PDF stays close to the weight of the originals.
- Edit pages: see them, drag to reorder, rotate one or all, remove single pages
  and save a new PDF. Pick several with a click (Shift for a range), open any
  page in large and undo before saving.
- Compress by recompressing the photos inside, in two levels. Text stays sharp,
  and photos in print colors (CMYK) keep their colors.
- Convert every page to JPG or PNG, split into one PDF per page, or turn the
  text into Markdown.
- Thumbnails of a long PDF load as you scroll. They come from the PDF reader
  built into Windows.
- A removed page leaves the PDF for good, even when bookmarks pointed to it.

### Text

- Turn PDFs and text files into Markdown: headings by text size, paragraphs,
  lists and two-column pages in reading order. Headers and page numbers that
  repeat are left out. Text files saved by Notepad keep their accents.

### The app

- One screen in three steps: your files on the left and, on the right, what do
  you want to do and how, with a line under each option saying what it does and
  the button at the bottom.
- Each row says what will happen to that file before you run it, and why a file
  is left out when the chosen action does not use it. A new format is promised
  only when it is certain. With more than one kind of file, a filter works with
  images, PDFs or text files only.
- Adding files after a job keeps what was already saved and runs only the new
  ones.
- Clearing the list by mistake can be undone.
- Every file shows its size before and after, and the total saved. Errors show
  in full under the file name and say what to do next; the rest keep going.
- Cancel a job while it runs. Files already saved stay and nothing is left half
  written.
- Continue with the result: the files just saved become the new list.
- A welcome the first time, with the language, the theme and how Livi is used
  in three steps.
- Settings: language, theme, and saving new files next to the original or
  always in one folder. If that folder is gone, Livi creates it again or says
  so before working. Livi remembers what you chose last time.
- Page changes that were not saved are never lost without asking: removing the
  PDF, switching to another one or closing the window asks first.
- Shortcuts: Ctrl+O to add, Ctrl+V to paste files copied in File Explorer,
  Ctrl+Enter to run, F6 to jump between the list and the options. Editing
  pages: Ctrl+A, Del, Esc, Ctrl+Z to undo and Ctrl+Y to redo.
- Spanish and English, light and dark.

### AI assistants

- Livi works for an assistant through the Model Context Protocol: start it with
  `--mcp` and it offers compress, convert, resize, join and edit pages as
  tools. Same rules as the window: new files, originals untouched, no
  connections. The assistant gets paths and sizes, never file contents.

### Windows

- Drop files or whole folders on the window.
- Open with → Livi for PDFs, images and text files. If Livi is already open,
  the files join the list.
- Compress with Livi in the right-click menu of File Explorer, for images and
  PDFs.

### Privacy and safety

- Everything runs on your computer. Livi has no accounts, analytics or
  telemetry; the only connection is the GitHub version checking for updates.
- The original is never overwritten. New files carry what was done in their
  name (`-compressed`, `-joined`, `-pages`).
- A damaged file cannot take the app down: it shows an error on its own row.
