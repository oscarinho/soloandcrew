# O7 — Integración de los módulos

- Módulo: Operación
- Agente / modelo: Claude Code / sonnet (corrida larga)
- Depende de: E2 (y W1 por el apilado de esta cola). En main ya están X1, V1, Z1, D1, G1, U2 y el resto de O6.
- Te necesita: fusionar. Después, solo si esta tarjeta añadió una migración (la FK de G1 a la Biblioteca), ejecutar primero `npx supabase db push --remote --dry-run` y, si la lista es la esperada, `npx supabase db push --remote`.

## Objetivo

Dejar todos los módulos alcanzables desde la barra lateral de U2, con el repo consistente después de las fusiones, y conectar generación y editor con la Biblioteca.

## Alcance

- `lib/nav.ts` y `app/espacio/nav.tsx`: una sola lista coherente, todos con `ready: true`. Conserva las secciones que ya estaban (Hoy, Personas, Tareas, Calendario, Contenido, Marca, Páginas, Aprobaciones, Ajustes) y asegúrate de que estén Tableros `/espacio/tableros`, Biblioteca `/espacio/biblioteca`, Pizarra `/espacio/pizarra`, Documentos `/espacio/documentos`, Identidad `/espacio/identidad`, Generación `/espacio/generacion` y Editor `/espacio/editor`. Si W1 o E2 ya las añadieron, no las dupliques; puedes reordenar una vez para que el menú quede natural, por ejemplo: Hoy, Personas, Tareas, Calendario, Tableros, Contenido, Editor, Pizarra, Generación, Biblioteca, Documentos, Páginas, Marca, Identidad, Aprobaciones, Ajustes. Lee las entradas desde `lib/modules/*.ts` (`moduleLink`) cuando existan. Si faltara algún `lib/modules/<nombre>.ts` porque su tarjeta no llegó, omite esa entrada.
- Iconos en `app/espacio/nav.tsx` (lucide-react, sin añadir paquetes): Tableros `LayoutDashboard`, Biblioteca `Image`, Pizarra `Pencil`, Documentos `Files`, Identidad `Fingerprint`, Generación `Sparkles`, Editor `Shapes`. No rompas los iconos que ya tienen las secciones de U1.
- Verificar que `lib/supabase/types.ts` coincide con el esquema completo (regenerar con el generador si CI lo marca), que `package-lock.json` es consistente con `npm ci` y que `.github/workflows/ci.yml` tiene un solo `supabase start` con la lista `-x` sin `storage-api` (en main ya está así; no lo toques si no hace falta).
- Si W1 y E2 tocaron `next.config.ts`, deja una sola lista `transpilePackages` que incluya lo que cada una necesite (`@excalidraw/excalidraw`, `konva`, `react-konva`) sin quitar `cacheComponents`, `partialPrefetching` ni `experimental.serverActions.bodySizeLimit`.
- Conectar G1 con X1: las imágenes generadas deben quedar como `media_asset` con `origin = 'generated'` y una FK compuesta de `gen_output (workspace_id, media_asset_id)` a `media_asset (workspace_id, id)` (la columna ya existe, pero la migración de G1 dejó la FK para O7). `public.gen_record_image` ya inserta en `media_asset` cuando la tabla existe; no reescribas esa ruta si ya funciona. Quita el `TODO(O7)` de `lib/generacion/library.ts`. Si hace falta una migración, créala con `npx supabase migration new gen_output_media_fk` (timestamp posterior al de E2). No edites migraciones ya existentes.
- Conectar E2 con X1 y G1: importar desde la Biblioteca y desde lo generado, y exportar PNG/JPG a `media_asset`; resuelve los `TODO(O7)` de `lib/editor/export.ts` si E2 dejó el fallback.
- Añadir `scripts/fix-pr-types.sh`: dado el número de un PR, hace `gh pr checkout`, espera sus checks con `gh pr checks --watch --fail-fast`, y si falla un job de Actions descarga el artefacto `types-generated` de la corrida fallida (`gh run download <id> -n types-generated`), copia `types.generated.ts` a `lib/supabase/types.ts`, hace commit y push al mismo PR. Si el fallo no es de types, imprime las últimas líneas de `gh run view --log-failed` y termina con error. Compatible con bash 3.2, sin dependencias. No hagas push a `main`.
- Quita de `docs/agent/` cualquier referencia obsoleta si la hubiera (por ejemplo, que la cola por defecto siga siendo la de O6). No toques más.

## Fuera de alcance

Funcionalidades nuevas en los módulos, enlaces entre módulos que no sean los de Biblioteca/Generación/Editor (por ejemplo tarjeta de tablero con tarea de C3b), migración de P1 a D1, aplicar el brand kit de B1 dentro del editor, replicar imagen o voz con la bóveda V1, implementar los adaptadores stub de G1 (Anthropic, xAI, Google, ElevenLabs), cambiar colores o tipografías de U2.

## Criterios de aceptación (criterio de terminado)

Los módulos que hayan llegado a main aparecen en la barra lateral y abren. Una imagen generada en G1 se ve en la Biblioteca y se puede abrir en el Editor; un PNG exportado del Editor llega a la Biblioteca. Lint, typecheck, test y build en verde; el job `db` de CI en verde.

## Pruebas obligatorias

Unitaria de `lib/nav.ts`: sin rutas repetidas y con todas las rutas de módulos que existen. `bash -n scripts/fix-pr-types.sh` pasa; si `shellcheck` está instalado, también debe quedar sin avisos.
