# Livi 0.1.2: Editar texto

Rama `jc/pasada-impeccable`. Commits nuevos, sin subir:

- `e8b7688` la función y la versión 0.1.2;
- `c6d445d` y `145ceaf` las dos pasadas de impeccable;
- `2d121cf` las herramientas para asistentes;
- `f246b73`, `d128f53` y `946a30d` la lista para llegar a 40/40.

## Qué hay de nuevo

**Editar texto**, un objetivo nuevo para PDF, después de Editar páginas.

- **Cambiar un texto del PDF:** clic en un texto y se reescribe en el mismo lugar. Conserva el tamaño y el color, y una letra parecida a la original.
  - Lo viejo **sale del archivo**: no queda tapado con blanco. El resto del renglón no se mueve.
  - Si la letra original no es Arial, Times ni Courier, la columna dice cuál era.
- **Escribir encima:** clic en un lugar vacío, o el botón "Agregar texto" para hacerlo con el teclado. Se puede escribir en varios renglones.
- **Letra, estilo, tamaño y color:**
  - letra Arial, Times o Courier (las que trae todo lector de PDF);
  - normal o negrita;
  - tamaño de 4 a 96 pt;
  - color negro, azul, rojo, o el original si es un texto del PDF.
- **Mover:** con el asa a la izquierda del texto, arrastrando o con las flechas (Mayús mueve de a 10).
- **Navegar y acercar:** en una barra debajo de la hoja.
  - zoom con Ctrl + rueda (queda quieto lo que está bajo el mouse), Ctrl + / Ctrl - y botones;
  - el porcentaje es el tamaño real de la hoja; un clic pasa de "página entera" a "ajustada al ancho" (Ctrl + 0);
  - número de página editable, RePág y AvPág;
  - "Páginas con cambios" en la columna, para ir directo a cada una.
- **Buscar en el PDF** (Ctrl + F): en todas las páginas, sin mayúsculas ni tildes. Un clic en un resultado lo abre para cambiarlo; Enter pasa al siguiente.
- **Ver el original:** el botón "Original" muestra la página sin cambios. Mientras tanto la columna queda quieta; Esc o el mismo botón vuelven.
- **Estilo del próximo texto:** sin nada elegido, la columna muestra "Texto nuevo" con letra, tamaño y color para elegirlos antes de escribir.
- **Revisar antes de guardar:**
  - lo cambiado queda con un filete punteado;
  - la columna cuenta los cambios y en cuántas páginas están;
  - si un texto no entra, guardar pide confirmar: "Revisar" lleva al primero, "Guardar igual" sigue. En la columna, "Ir al siguiente" los recorre y su página se marca en rojo.
- **Avisos que frenan errores:**
  - Un texto que no entra en su lugar, que pisa el de al lado o se baja sobre otra línea, se marca en rojo y se cuenta en el resumen.
  - Una letra que el PDF no puede escribir (✓, →, emoji) se nombra y no deja guardar.
- **Deshacer y Rehacer** arriba, de a palabras, también adentro del campo (Ctrl + Z / Y). Llevan a la página del cambio. "Dejar como estaba" devuelve un texto al original.
- **Avisos del PDF:** si tiene firma digital ("al guardar, la firma deja de valer") y si la página tiene texto girado que no se puede cambiar.
- **Aviso legal**, como pediste:
  - la primera vez se ve entero en la columna, con "Entendido": "Usá esta función solo con documentos que te corresponda modificar. Lo que hagas con el archivo editado es tu responsabilidad: Tiny Studio no se hace cargo del mal uso.";
  - después queda una línea corta;
  - el texto completo sigue en Cómo funciona, y también figura en PRODUCT.md y en la nota de la versión.
- **Guardado:**
  - `nombre-editado.pdf` al lado del original;
  - si ya se llamaba así, sigue la cuenta (`-editado-2`) en lugar de "-editado-editado";
  - "Seguir con el PDF nuevo" lo toma como lista.
- **Para asistentes**, en `livi.exe --mcp`:
  - `read_pdf_text` lista los textos de una página;
  - `edit_pdf_text` reescribe o agrega texto.

Otros ajustes de la versión:

- Al editar páginas o texto, la lista de "¿Qué querés hacer?" se pliega en un desplegable, para dejar lugar al trabajo.
- Los títulos del encabezado dicen "Editar páginas" y "Editar texto".
- Lo que ya estaba en la rama: reintentar un archivo desde su fila, preguntar antes de perder cambios sin guardar, y la columna entra en 1366 × 768.

## Cómo está hecho

- `src-tauri/src/pdf_text.rs`:
  - **Leer:** toma los pedazos de texto que ya leía `markdown.rs` y los agrupa en tramos. Un tramo nuevo empieza con un hueco de un cuerpo de letra o con un cambio de estilo. Las posiciones se dan sobre la página como se ve, ya girada y recortada.
  - **Borrar lo reemplazado:** cada texto borrado pasa a ser un corrimiento del mismo ancho dentro de su `TJ`. Por eso nada se mueve.
  - **Escribir lo nuevo:** va al final del contenido, aislado entre `q` y `Q`, con fuentes estándar Type1 en WinAnsi.
- `markdown.rs`: el lector ahora guarda, de cada pedazo, la operación, la fuente, el color y si es invisible.
- La pantalla:
  - `src/ui/organisms/TextCanvas.tsx` dibuja la página;
  - `src/windows/main/usePdfText.ts` lleva los cambios y el historial;
  - el paso de la columna está en `MainWindow.tsx` (`writeStep`).
- La vista coincide con el PDF. Usa Arial, Times New Roman y Courier New, que miden igual que Helvetica, Times y Courier. La línea de base sale de las medidas de cada fuente.

## Probado

- **Pruebas automáticas:** 71 del motor (14 de texto, con el texto girado y la firma, y 1 del modo para asistentes) y 25 de la pantalla (con la búsqueda y Ctrl + F).
- **En la app, con un PDF real** impreso por Edge (fuentes recortadas como las de Word o Chrome):
  - cambiar "Nombre: Juana Pérez" por "Nombre: Ana Gómez";
  - escribir "Firma: ñandú" en dos renglones y en azul;
  - guardar y volver a abrir el resultado en Livi;
  - la celda de una tabla que no entra;
  - el "✓" que no deja guardar;
  - el zoom;
  - Agregar texto sin mouse.
  - ver el original y volver con Esc;
  - guardar con un texto que no entra: el diálogo, "Revisar" y "Guardar igual";
  - en un PDF de tres páginas: páginas con cambios, "Ir al siguiente", Deshacer desde otra página, el aviso de texto girado y la búsqueda con Enter;
  - Ctrl + Z de a palabras dentro del campo.

  Todo dio lo esperado.
- **Lo que no probé:** tema claro, inglés, 1366 × 768 con Editar texto abierto, PDF de muchas páginas, PDF escaneado y la versión instalada (MSIX o instalador).

## Puntaje de impeccable

| Revisión | Puntaje | Banda |
|---|---|---|
| Primera, apenas terminada la función | 24/40 | Aceptable |
| Segunda, después de la primera pasada | 29/40 | Bueno |
| Tercera, con la lista hecha (`f246b73`) | 30/40 | Bueno |
| Cuarta (`d128f53`) | 38/40 | Excelente |
| Quinta, con la búsqueda (`946a30d`) | 39/40 | Excelente |
| Sexta (`10068b3`) | **40/40** | Excelente |

Cada revisión la hizo un revisor aparte, que leyó el código y miró capturas reales de la app sin conocer mis conclusiones. Todo lo que marcó se probó después en la app, con un PDF de una página y otro de tres con texto girado.

El detector automático de impeccable no encuentra nada. Ojo: en archivos `.tsx` solo busca patrones en el código. Revisar la ventana en vivo (CDP) no se puede en este proyecto, porque con `--remote-debugging-port` la página queda en blanco.

## Lo que se puede sumar después (no baja el puntaje)

- **Cambiar todos:** debajo de los resultados de la búsqueda, "Cambiar todos por…" para un nombre que se repite, en un solo paso de Deshacer.
- **Marcar lo encontrado** en negrita dentro de cada resultado.
- **Elegir varios textos** (Mayús + clic) para cambiarles la letra o el color juntos.
- **Que la búsqueda no espere** cuando todas las páginas ya están leídas.

## Para que todo funcione bien (límites conocidos)

- **Firmas digitales:** editar un PDF firmado invalida la firma, como en cualquier editor. La columna lo avisa cuando el PDF tiene firma.
- **Texto que no se puede tocar:**
  - el que está dentro de objetos reutilizables (Form XObjects), común en membretes y plantillas;
  - el girado (la columna avisa cuando la página tiene);
  - el de páginas escaneadas.
  Sobre esas páginas se puede escribir encima igual.
- **Letras:** solo las de Windows-1252 (castellano e inglés completos). Para otros idiomas habría que incrustar una fuente TrueType propia.
- **Letra parecida, no igual:** una línea en Calibri o en la letra propia de una marca se reescribe en Arial. Igualarla de verdad pide incrustar esa fuente, y su licencia lo tiene que permitir.
- **Fondo de lo reemplazado en la vista:** se toma el color del papel alrededor. Sobre fondos con dibujo o degradado la vista puede mostrar un parche. En el PDF guardado no hay parche: el texto viejo se borra.

## Antes de publicar la 0.1.2

1. Probar Editar texto en tema claro, en inglés y en 1366 × 768.
2. Que Agustín revise e integre `jc/pasada-impeccable` a `main`.
3. Etiquetar `v0.1.2` y subir la etiqueta, que publica en GitHub. La nota ya está en `docs/release-notes/0.1.2.md`.
4. `powershell -File scripts/build-msix.ps1` y el envío en el Centro de partners. En la ficha de la Store conviene sumar Editar texto y el aviso de uso.
