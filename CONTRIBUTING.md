# Contributing to Livi

Thanks for taking the time. A few notes so your change lands smoothly.

## Before you start

For anything bigger than a small fix, open an issue first and tell us what you
want to change. It saves both of us time if the idea needs adjusting.

## Setup

```sh
npm install
npm run tauri dev
```

Rust tests:

```sh
cargo test --manifest-path src-tauri/Cargo.toml
```

## Code

- TypeScript is strict. Run `npx tsc --noEmit` before opening a pull request.
- Formatting is Prettier (single quotes, no semicolons, 100 columns) and
  `cargo fmt` for Rust.
- Names in code are in English. Interface text goes in `src/lib/i18n.ts`, in
  Spanish and English.
- Layers: `src-tauri/src/images.rs` and friends are pure functions over bytes;
  `jobs.rs` handles disk, threads and progress; commands stay thin. On the
  interface side, `src/lib` holds the domain (actions, presets, jobs) and knows
  nothing about React components.
- UI pieces follow atomic design: `src/ui/atoms` know nothing about files,
  `molecules` and `organisms` can. Reuse what exists before adding a new piece.
- Colors, radii and spacing come from the tokens in `src/styles.css`. No loose
  hex values in components.
- Livi never overwrites a file and never sends anything over the network.
  Changes that break either rule won't be merged.

## Commits

Use [Conventional Commits](https://www.conventionalcommits.org) with a scope,
describing the result: `fix(images): las fotos del celular salen derechas`.

## License

By contributing you agree that your work is released under the Apache 2.0
license, like the rest of the project.
