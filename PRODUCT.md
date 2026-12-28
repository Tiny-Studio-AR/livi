# Livi

**Para quién:** cualquiera que necesita achicar, unir o convertir un PDF o una
tanda de imágenes y no quiere subirlos a una página: estudios contables,
abogados, docentes, diseñadores, quien manda documentación por mail o WhatsApp.

**Para qué:** procesar PDF e imágenes en la propia compu. Gratis, sin cuenta y
sin límites. Nada sale de la máquina. Además es, con Captu, la vidriera del
estudio: una herramienta libre, cuidada, firmada por Tiny Studio.

**Plataforma:** app de escritorio para Windows 10 y 11 (Tauri 2). Se distribuye
por Microsoft Store y por GitHub.

**Tono:** voseo rioplatense en español, inglés simple en la otra versión.
Frases cortas, sin adjetivos de venta. La interfaz habla de lo que hace el
usuario ("Comprimir", "Guardar"), nunca de sí misma.

**Principios de diseño:**

- Un solo flujo: arrastrás archivos, elegís qué hacer, ves el antes y el
  después con el peso, y guardás.
- Preajustes antes que opciones: "Para WhatsApp", "Para mail", "Para la web".
  Lo fino queda detrás de "Ajustar": formato, calidad y tamaño a mano.
- Se elige qué se quiere lograr (comprimir, juntar, cambiar formato, cambiar
  tamaño, páginas) y Livi hace lo que corresponde con cada tipo de archivo.
- El original no se toca: el resultado se guarda al lado, con lo que se le
  hizo en el nombre ("-comprimido", "-unido").
- Local de verdad: la app no manda archivos ni datos de uso a ningún lado.
- Discreta: un solo color de acento, el verde de la marca, para lo activo.
- Honesta: lo que sale imperfecto se dice (PDF con tablas a Markdown).

## Alcance

**Versión 1**

- Imágenes: comprimir, convertir entre JPG, PNG, WebP y AVIF, cambiar el
  tamaño de muchas a la vez. Abre también HEIC, JFIF, BMP, GIF y TIFF.
- PDF: unir, separar o sacar páginas, reordenar con miniaturas, rotar,
  imágenes a PDF, PDF a imágenes, y una compresión simple.
- Editar texto de un PDF: reescribir una línea (lo viejo sale del archivo) o
  escribir encima en Arial, Times o Courier. Con el aviso de que se use solo en
  documentos que a uno le corresponda modificar.
- Markdown: TXT y PDF con texto a `.md`.
- CSV y TSV: verlos como tabla y pasarlos a Excel, PDF o Markdown. Sin editar
  celdas ni fórmulas: Livi no es una planilla.
- Clic derecho en el Explorador: declarado en el paquete de la Store y
  escrito por el instalador en la versión de GitHub.

**Versión 2:** compresión fina de PDF, quitar el fondo sin internet, PDF
escaneado a texto.

**Versión 3:** achicar video para WhatsApp o la web.
