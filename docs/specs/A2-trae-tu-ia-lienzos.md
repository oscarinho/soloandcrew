# A2 — Trae tu propia IA en Pizarra, Diseño y Documentos (aplazada hasta después del piloto)

- Módulo: Pizarra, Editor de diseño, Documentos y Páginas
- Decidido por Óscar (30 nov 2026): **después del piloto**. La spec va a `main` para tenerla lista, pero no entra en la cola de ahora.
- Agente / modelo: Claude Code / sonnet (corrida larga)
- Depende de: A1 (reutiliza `lib/byoai/` y `components/byoai/prompt-panel.tsx`). **Aplazada:** la revisión DevOps pide congelar los módulos que no están en el piloto. Solo entra si Óscar la añade a `CARDS`.
- Migración: **ninguna**.
- Te necesita: solo fusionar.

## Objetivo

El mismo «Copiar prompt» y «Pegar resultado» de A1, ahora en los lienzos: pedirle a cualquier IA «una elipse al centro y un rectángulo verde», o un diagrama de flujo, y pegarlo. Cada módulo usa el formato que ya entiende, sin convertir entre formatos de forma frágil.

## Alcance

Formatos (validadores puros en `lib/byoai/formats/`):

- **Pizarra, `excalidraw-skeleton.ts`:** arreglo JSON de «element skeletons» de Excalidraw (`type`, `x`, `y` y opcionales `width`, `height`, `backgroundColor`, `strokeColor`, `strokeWidth`, `strokeStyle`, `fillStyle`, `text`, `fontSize`, `label.text`, `start`, `end` e `id`).
  - Tipos permitidos: `rectangle`, `ellipse`, `diamond`, `text`, `arrow` y `line`. Rechaza `image`, `frame`, `embeddable`, `iframe` y cualquier `link`.
  - Hasta 500 elementos, textos ≤ 2000, coordenadas en ±100 000 y colores `#rgb`/`#rrggbb` o `transparent`.
  - zod `strict` en cada elemento.
  - Se convierte en el navegador con `convertToExcalidrawElements` (exportado por `@excalidraw/excalidraw` 0.18.1) y el resultado pasa por `sanitizeScene` de `lib/pizarra/scene.ts` antes de guardar.
  - Se **añade** a la escena actual, desplazado para no tapar lo existente; no la sustituye.
- **Pizarra, `mermaid.ts`:** texto Mermaid de hasta 20 000 caracteres. Se convierte con `parseMermaidToExcalidraw` y después con `convertToExcalidrawElements`.
  - `@excalidraw/excalidraw@0.18.1` ya depende de `@excalidraw/mermaid-to-excalidraw@2.2.2` (MIT). Añádela como dependencia directa en esa versión exacta (`npm install --save-exact @excalidraw/mermaid-to-excalidraw@2.2.2`) para no importar una dependencia transitiva. Comprueba en `package-lock.json` que no se duplica.
  - Pasa `maxTextSize: 20000` y `maxEdges: 300`.
  - Si devuelve `files` (un diagrama no convertible que se inserta como imagen), muestra el error «Ese tipo de diagrama no se puede editar; usa flowchart, sequence, class, ER o state» y no lo insertes.
- **Diseño, `design-document.ts`:** el JSON del documento propio v1 de `lib/editor/schema.ts` (`version`, `width`, `height`, `background` y `layers` de `text`, `shape` o `image`).
  - Pasa por el `sanitizeDocument` existente y el límite de 5 MB.
  - Las capas `image` pegadas se **descartan** (avisa cuántas): las imágenes entran por la Biblioteca, no por la IA.
  - Opción «Sustituir capas» (con `Dialog` de confirmación) o «Añadir capas».
  - **No** aceptes SVG en esta tarjeta.
- **Documentos (BlockNote) y Páginas, `markdown-doc.ts`:** Markdown de hasta 100 000 caracteres.
  - Antes de convertir, quita el HTML crudo (etiquetas y comentarios) y los enlaces que no sean `http(s)` ni relativos.
  - En Documentos: `editor.tryParseMarkdownToBlocks` en el cliente y validación del resultado con `lib/documentos/validation.ts` (contenido ≤ 2 MB).
  - En Páginas: se guarda en `body_md` tal cual (≤ 100 000). Se muestra con `lib/markdown.ts`.

UI: el panel de A1 en `/espacio/pizarra/[id]` («Dibujar con tu IA», con pestañas «Formas» y «Diagrama Mermaid»), en `/espacio/editor/[id]` («Diseñar con tu IA»), en `/espacio/documentos/[id]` («Escribir con tu IA», que inserta en el cursor o al final) y en `/espacio/paginas` («Crear con tu IA»). Plantillas nuevas en `BYOAI_TEMPLATES`. Cada una lleva un ejemplo válido de su formato, comprobado en las pruebas.

## Archivos propios

`lib/byoai/formats/{excalidraw-skeleton,mermaid,design-document,markdown-doc}.ts`, `lib/byoai/templates.ts` (solo añadir plantillas), `app/espacio/pizarra/[id]/**`, `app/espacio/editor/[id]/**`, `app/espacio/documentos/[id]/**`, `app/espacio/paginas/**`, `package.json` y `package-lock.json` (solo la dependencia indicada), `tests/a2-*.test.ts`.

No toques: migraciones, `lib/pizarra/scene.ts`, `lib/editor/schema.ts` y `lib/documentos/validation.ts` (solo se importan), `components/ui/**`, `components/shell/**`, `app/espacio/nav.tsx`, `lib/nav.ts`, `next.config.ts`.

## Fuera de alcance

SVG pegado (ni como capa ni como imagen), imágenes generadas por la IA dentro del JSON, convertir SVG a capas de Konva, Mermaid en Documentos, plantillas guardadas en base de datos, colaboración en tiempo real.

## Criterios de aceptación (criterio de terminado)

En la Pizarra, al pegar el skeleton de ejemplo (una elipse y un rectángulo verde), se añaden las dos formas. Un flowchart Mermaid de 4 nodos queda como formas editables. En Diseño, un JSON con una capa de texto y otra de forma se añade, y una capa `image` se descarta con aviso. En Documentos, el Markdown con `<script>` y un enlace `javascript:` entra sin ellos. Lint, typecheck, test y build en verde, y `next build` no falla por la dependencia.

## Pruebas obligatorias

- `tests/a2-formatos-unit.test.ts`:
  - Skeleton: tipo prohibido (`image`, `iframe`), `link`, más de 500 elementos, color inválido, clave extra y el ejemplo de la plantilla, que pasa.
  - Mermaid: más de 20 000 caracteres y texto vacío.
  - Documento de diseño: capa `image` descartada, más de 5 MB y `layers` ausente.
  - Markdown: elimina `<script>`, `<img onerror>`, `<!-- -->` y `javascript:`, y conserva títulos, listas y enlaces `https`.
- Cada plantilla de `BYOAI_TEMPLATES` tiene un `example` que su propio validador acepta (prueba que recorre todas).
