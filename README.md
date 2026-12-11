# Livi

PDF e imágenes sin subir nada a internet. Gratis, sin cuenta y sin límites.
Una app de escritorio para Windows hecha por [Tiny Studio](https://tinystudioar.com).

## Estado

En desarrollo. Hoy la app abre, recibe archivos arrastrados y los lista con su
peso. Las funciones de imágenes y PDF están en camino; el alcance está en
[PRODUCT.md](PRODUCT.md).

## Desarrollo

Hace falta Node 24, Rust estable y las Build Tools de Visual Studio.

```
npm install
npm run tauri dev
```

Pruebas del motor:

```
cargo test --manifest-path src-tauri/Cargo.toml
```

## Licencia

Código bajo Apache 2.0 (ver [LICENSE](LICENSE) y [NOTICE](NOTICE)). El nombre y
el logo no están cubiertos por la licencia: ver [TRADEMARKS.md](TRADEMARKS.md).
