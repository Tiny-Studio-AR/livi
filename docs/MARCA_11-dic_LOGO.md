# Marca Livi: símbolo y logo

Fuente: `C:\Tiny studio\Logos\livi.ai` (mesas `livi-simbolo-1024`, `livi-simbolo-16`,
`livi-logo-light`, `livi-logo-dark`; la capa "Livi grilla" tiene la construcción).

## Archivos

| Archivo | Uso |
|---|---|
| `assets/brand/livi-symbol.svg` | Símbolo, ícono de la app, Store, README. Base de `npx tauri icon`. |
| `assets/brand/livi-symbol-16.svg` | Solo a 16 px (favicon, barra de título). Dibujo simplificado. |
| `assets/brand/livi-logo-light.svg` | Símbolo + palabra sobre fondo claro. |
| `assets/brand/livi-logo-dark.svg` | Símbolo + palabra sobre fondo oscuro. |

Los íconos de `src-tauri/icons` ya salen del símbolo nuevo.

## Reglas

- Verde de marca `#0FA968` (`--color-brand`). Para texto chico sobre claro,
  `--color-positive` (#0B7A4B): el verde de marca no llega a 4.5:1.
- Tinta `#16161D` para la palabra sobre claro; blanco sobre oscuro.
- Contenedor: cuadrado con radio de 21,9 % del lado (224 en 1024), igual que Captu.
- Símbolo: hoja con una flecha que sale de ella, todo sobre pendiente 1:2,
  en grilla de 64. Siempre blanco sobre el verde; no recolorear ni separar.
- Lockup (mismas reglas que Captu): palabra en Arial Bold pasada a contornos,
  altura de x centrada en el símbolo, separación = 1/4 del alto del símbolo.
  Usar los SVG; no recomponerlo con texto vivo.
- Área de respeto: 1/4 del alto del símbolo alrededor del lockup.
- Debajo de 24 px, usar `livi-symbol-16.svg`.
- Sin sombras, degradés, brillos ni contornos agregados.

## Pendiente

- `src-tauri/store/Assets/*` y las imágenes del instalador, desde `livi-symbol.svg`.
- `icon.ico` hoy sale del símbolo grande; si a 16 px se empasta, armarlo con la versión de 16.
