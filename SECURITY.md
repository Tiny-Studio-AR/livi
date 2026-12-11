# Security

## Reporting a vulnerability

If you find a security problem in Livi, please don't open a public issue.
Report it privately through the **Security** tab of this repository
("Report a vulnerability"). We'll reply within a week and keep you posted
until it's fixed.

Include what you found, how to reproduce it and the Livi version you use.

## Supported versions

We fix security problems in the latest released version. Livi updates itself,
so keeping it up to date is enough.

## How Livi protects you

- **Nothing leaves your computer.** Livi has no accounts, analytics or
  telemetry. Files are read and written on your disk, and processing runs
  locally.
- **Originals stay as they are.** Results are written as new files next to the
  original. Livi never opens a file for writing if it already exists.
- **Assistants get the same rules.** In `--mcp` mode Livi opens no connection:
  it talks to the assistant that started it and nothing else, writes only new
  files and answers with paths and sizes, never file contents.
- **Signed updates.** Every update of the GitHub version is signed with a key
  only Tiny Studio holds. Livi checks that signature before installing anything.
  The Microsoft Store version is updated by the Store.
- **Locked down interface.** The app only loads its own files. A content
  security policy blocks remote scripts and connections, and the window only
  has the permissions it needs.
- **Built in the open.** Releases are built by GitHub Actions from the tagged
  source, with pinned action versions and dependency audits on every change.
