# L1 — Importar y exportar Markdown: bóveda de Obsidian y exportación de Notion (aplazada hasta después del piloto)

- Módulo: Documentos (y Biblioteca para los adjuntos)
- Decidido por Óscar (30 nov 2026): **después del piloto**. Solo archivos: sin Notion API, que queda descartada por ahora. La spec va a `main` para tenerla lista.
- Agente / modelo: Claude Code / sonnet (corrida larga)
- Depende de: A2 (comparte `lib/byoai/formats/markdown-doc.ts` para limpiar el Markdown). **Aplazada:** Documentos no es un módulo del piloto. Entra solo si Óscar la añade a `CARDS`.
- Migración: nueva. Créala con `npx supabase migration new importar_markdown` y **no la renombres**: el CLI le pone la hora UTC actual. Comprueba que su prefijo es mayor que el de la última migración de la base (`ls supabase/migrations | tail -1`); si no lo es, renómbrala a ese prefijo más un minuto. Nunca uses fechas futuras (desde S1, revisión C4).
- Te necesita: fusionar y después `npx supabase db push --remote --dry-run` y luego `npx supabase db push --remote` (sin `--include-all`).

## Objetivo

Traer las notas de Obsidian y Notion sin perder la estructura y poder sacarlas de vuelta en Markdown, para que nada quede atrapado en Solo & Crew. Obsidian guarda la bóveda en archivos `.md` con carpetas, frontmatter y `[[wikilinks]]`. Notion exporta un zip «Markdown & CSV»: las páginas en `.md` y las bases de datos en CSV (https://www.notion.com/help/export-your-content).

## Alcance

Migración nueva (`set search_path = ''` en todo; sin funciones nuevas expuestas, salvo que hagan falta, y entonces sin EXECUTE para `anon`/`public`):

- `alter table public.doc add column import_key text constraint doc_import_key_len check (char_length(import_key) between 1 and 512)` y `create unique index doc_import_key_uq on public.doc (workspace_id, import_key) where import_key is not null`. La clave es `origen:ruta-normalizada`, por ejemplo `obsidian:Proyectos/Oferta.md`. Si se reimporta, se actualiza el documento en vez de duplicarlo, solo si la persona elige «Actualizar los existentes».
- `lib/supabase/types.ts` con la columna.

Biblioteca pura `lib/markdown-io/`:

- `zip.ts`: lista y lee entradas con `fflate` (MIT; `npm install --save-exact fflate@0.8.3`).
  - Límites: zip ≤ 50 MB, ≤ 2 000 entradas, entrada descomprimida ≤ 20 MB, total descomprimido ≤ 200 MB y tasa de compresión por entrada ≤ 100:1 (zip bomb).
  - Rechaza rutas absolutas, con `..`, con `\` o con bytes de control (zip-slip).
  - Ignora `.obsidian/`, `.trash/`, `__MACOSX/` y los archivos ocultos.
- `frontmatter.ts`: separa el bloque YAML inicial (`---`). Lee solo `title`, `tags` (lista o texto con comas) y `aliases`, con un parser propio de `clave: valor` y listas `- item`. **No** añadas una librería YAML. Lo demás se ignora y se guarda en una lista de avisos. Las etiquetas pasan a minúsculas con las reglas de `private.doc_tags_valid`; las que no cumplen se descartan con aviso.
- `obsidian.ts`: `rewriteWikilinks(md, resolve)`. Convierte `[[Nota]]`, `[[Nota|alias]]`, `[[Carpeta/Nota]]` y `[[Nota#Encabezado]]` en `[texto](/espacio/documentos/<id>)`. Si no se resuelve, deja el texto plano y lo avisa. Los `![[archivo.png]]` y `![](ruta.png)` pasan a imagen de la Biblioteca. Las referencias de bloque `#^id` se quitan del destino (no son Markdown estándar; https://help.obsidian.md/links).
- `notion.ts`:
  - `stripNotionId(name)` quita el sufijo ` <32 hex>` de archivos y carpetas.
  - Resuelve los enlaces relativos `Pagina%20abc….md` a documentos.
  - Los callouts llegan como HTML: conviértelos en cita (`> `) con su texto plano.
  - Cada CSV de base de datos se ofrece como «Contactos» (pasa al flujo de I1), «Tareas» (pasa a `parseTasks` de A1) o «Tabla en un documento» (una tabla de BlockNote, ≤ 200 filas × 20 columnas).
- `tree.ts`: de las rutas al árbol de `doc`. Cada carpeta se vuelve un documento padre con su nombre, y una nota `Carpeta.md` junto a la carpeta `Carpeta/` (el patrón de Notion) se fusiona con ella. El orden es alfabético, con `position` creciente.
- `export.ts`: `docToMarkdown(blocks, meta)` con `blocksToMarkdownLossy` de BlockNote, más frontmatter (`title` y `tags`), y `treeToZip(docs)`, con las carpetas según `parent_id` y las imágenes dentro de `assets/`. Los enlaces internos vuelven a rutas relativas `.md`.

Flujo (`/espacio/documentos/importar`):

1. Subes el zip o eliges varios `.md`. Todo se descomprime y se convierte **en el navegador**, con `BlockNoteEditor.create()` sin montar y `tryParseMarkdownToBlocks`, después de pasar por `markdown-doc.ts` de A2.
2. Vista previa: árbol, número de notas, adjuntos, enlaces sin resolver y avisos. Opciones: «Crear dentro de…» (documento padre) y «Actualizar los existentes».
3. Confirmar. Se envía por lotes de 20 documentos a una Server Action que revalida cada uno con `lib/documentos/validation.ts` (contenido ≤ 2 MB y título ≤ 200) e inserta con la sesión del usuario (decide la RLS).
   - Primera pasada: crea los documentos.
   - Segunda pasada: reescribe los wikilinks con los ids reales.
   - Los adjuntos van por el flujo de subida de la Biblioteca (`validateMediaFile`, `mediaStoragePath`), con su mime comprobado. SVG y HTML **no** se suben: se avisa.
4. Informe final: creados, actualizados, omitidos (con su motivo) y un enlace al documento padre.

Exportar: en cada documento, «Descargar .md», y en la lista, «Exportar todo (.zip)». Todo se genera en el navegador con lo que la persona ya puede leer.

## Archivos propios

`supabase/migrations/<timestamp>_importar_markdown.sql`, `lib/supabase/types.ts`, `lib/markdown-io/**`, `app/espacio/documentos/importar/**`, `app/espacio/documentos/page.tsx` (botones Importar y Exportar todo), `app/espacio/documentos/[id]/page.tsx` (botón «Descargar .md»), `app/espacio/documentos/actions.ts` (acción por lotes), `package.json` y `package-lock.json` (solo `fflate`), `tests/l1-*.test.ts`.

No toques: `lib/documentos/validation.ts`, `lib/biblioteca/*` (solo se importan), `lib/crm/import.ts`, migraciones existentes, `components/ui/**`, `components/shell/**`, `app/espacio/nav.tsx`, `lib/nav.ts`, `next.config.ts`.

## Fuera de alcance

Sincronizar en vivo con Obsidian o Notion, la Notion API, importar el HTML o el PDF de Notion, plugins de Obsidian (Dataview, Canvas `.canvas`, Excalidraw de Obsidian), referencias de bloque, transclusiones de secciones, comentarios de Notion y vistas de bases de datos.

## Criterios de aceptación (criterio de terminado)

- Una bóveda de ejemplo con 2 carpetas, 6 notas, frontmatter con `tags`, 3 wikilinks (uno con alias y otro con encabezado) y una imagen se importa como árbol: las etiquetas en minúsculas, los enlaces abren el documento correcto y la imagen se ve desde la Biblioteca.
- Un zip de Notion con nombres `Reunión 1a2b…(32 hex).md` y un CSV queda con los nombres limpios. El CSV se puede enviar a Contactos.
- Reimportar con «Actualizar los existentes» no duplica.
- Un zip con `../evil.md` o con una tasa de compresión de 1000:1 se rechaza entero.
- «Exportar todo» devuelve un zip que, abierto como bóveda en Obsidian, conserva carpetas, títulos y enlaces.
- Lint, typecheck, test y build en verde, y jobs `check` y `db` en verde.

## Pruebas obligatorias

- `tests/l1-markdown-io-unit.test.ts`:
  - `zip.ts` con zip-slip (`../`, `/abs`, `C:\`), zip bomb, más de 2 000 entradas y `.obsidian/` ignorado (con zips creados en la prueba con `fflate`).
  - `frontmatter.ts` sin frontmatter, con `tags` en lista y en texto, con etiquetas inválidas y con YAML raro (anclas, multilínea), que se ignora sin romper.
  - `rewriteWikilinks` en todas las variantes y con un enlace no resuelto.
  - `stripNotionId`, con y sin sufijo, y con un nombre que es justo un hash.
  - `tree.ts` con el caso `Carpeta.md` + `Carpeta/`.
  - Ida y vuelta: Markdown, luego bloques y luego Markdown otra vez conserva los títulos, las listas y los enlaces.
- `tests/l1-importar.test.ts` (`describe.skipIf` sin `SUPABASE_TEST_*`):
  1. `import_key` único por workspace; la misma clave en otro workspace no choca.
  2. Un viewer no puede importar (RLS de `doc`).
  3. Un agente no puede escribir `doc`.
