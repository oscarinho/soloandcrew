# E2 — Editor de diseño

- Módulo: Editor
- Agente / modelo: Claude Code / sonnet (corrida larga)
- Depende de: W1 (solo para apilar en esta corrida; no usa tablas de la pizarra)
- Migración: nueva, con `npx supabase migration new editor_diseno`. El timestamp tiene que ser posterior a la migración de W1 y, en cualquier caso, posterior a `20261129020000`. Si la creas a mano y W1 usó `20261129030000`, usa exactamente `supabase/migrations/20261129031000_editor_diseno.sql`.
- Te necesita: fusionar y, después, ejecutar primero `npx supabase db push --remote --dry-run` y, si la lista es la esperada, `npx supabase db push --remote`.

## Objetivo

Un editor propio para crear piezas (post, story, diapositiva de carrusel) y retocar lo que genera la IA. No se integra Canva ni se copia su marca o su interfaz. Es una pantalla de Solo & Crew, con el cascarón de U2, lienzo, capas y exportación.

## Librería (licencias comprobadas el 28 nov 2026)

Usa **Konva** y **react-konva**, ambas MIT, uso comercial libre, sin clave ni pago:

- `konva` en la versión exacta `10.11.0` (MIT; sigue siendo la última; los peers `canvas`, `skia-canvas` y `@napi-rs/canvas` son opcionales: no los instales).
- `react-konva` en la versión exacta `19.3.2` (MIT; sigue siendo la última; peer de React `^19.3.0` y Konva 7–10, compatible con React 19.3.0 del repo).

Instálalas con `npm install --save-exact konva@10.11.0 react-konva@19.3.2`. No añadas otra.

**No uses Polotno** (ni `polotno` ni `@polotno/*`): es un SDK de pago. Fabric.js también es MIT, pero no lo uses: esta tarjeta elige Konva por el binding oficial a React (`Transformer` para redimensionar y rotar).

No copies disposición, iconos ni textos de Canva. Barra de herramientas propia, simple, en español, con los componentes de U2.

## Alcance

Migración nueva, todo con prefijo `design_`:

- Tabla `design`:
  - Columnas: `id`, `workspace_id`, `title` (1 a 160), `preset` (`linkedin_post`, `story`, `carousel`, `custom`), `width int not null`, `height int not null` (ambos > 0 y ≤ 4096), `document jsonb not null` con check de que es un objeto con `version`, `width`, `height` y `layers` (arreglo) y `pg_column_size(document) <= 5242880`, `version int not null default 1`, `archived_at`, `created_by` (default `auth.uid()`), `updated_by`, `created_at`, `updated_at` y `unique (workspace_id, id)`. Un trigger BEFORE UPDATE sube `version` en 1 cuando cambia `document`.
- Tabla `design_template` (plantillas del usuario, no de la plataforma):
  - Columnas: `id`, `workspace_id`, `name` (1 a 120), `preset`, `width`, `height`, `document jsonb not null` (mismos checks que en `design`), `created_by`, fechas y `unique (workspace_id, id)`.
- `public.save_design(p_id uuid, p_expected_version int, p_title text, p_document jsonb) returns int` (`security invoker`, `set search_path = ''`): actualiza solo si `version = p_expected_version`; si no, `errcode '40001'` con `version_conflict`. EXECUTE a `authenticated`.
- RLS (el diseño es el recurso compartible, tipo `project`):
  - `design` SELECT: `public.can_access(workspace_id, 'project', id)` y `private.agent_allows(workspace_id, 'read')`.
  - `design` INSERT y DELETE: owner o employee, no agente.
  - `design` UPDATE: owner o employee, y contractor dentro de un diseño asignado; no viewer, no agente.
  - `design_template` SELECT, INSERT, UPDATE y DELETE: `public.has_role(workspace_id, '{owner,employee}')` y `not private.is_agent()`. Contractor, viewer y agentes no ven plantillas.
- Auditoría con trigger `security definer` (`set search_path = ''`): `design.create`, `design.delete`, `design.template.create`, `design.template.delete`.
- GRANT explícitos a `authenticated` y `service_role` y el `revoke` de privilegios no usados. `anon` nada.
- Storage:
  - Bucket privado `design-assets` (imágenes de capas y exportaciones): `insert into storage.buckets ... on conflict (id) do update`, `file_size_limit` 20971520, mime `image/png` e `image/jpeg`.
  - Helper `private.design_try_uuid(text)`.
  - Políticas solo para `bucket_id = 'design-assets'`: SELECT si el llamante puede ver el `design` cuya id es la segunda carpeta de `workspace_id/design_id/...`, o si es owner/employee del workspace de la primera carpeta (plantillas y exportaciones sueltas); INSERT y DELETE para owner o employee de ese workspace, no agente; el contractor puede INSERT/DELETE solo en un diseño que tenga asignado; sin UPDATE.
- `.github/workflows/ci.yml`: no lo toques si la línea de `supabase start` ya es `run: supabase start -x realtime,imgproxy,edge-runtime,logflare,vector,studio,mailpit,supavisor` (en main ya no incluye `storage-api`). Solo cámbiala si volviera a aparecer `storage-api` en la lista `-x`.
- `lib/supabase/types.ts` con el esquema nuevo (formato exacto del generador; si no puedes regenerar en local, déjalo y CI lo corrige).
- Si `next build` falla por Konva, el único cambio permitido en `next.config.ts` es añadir `transpilePackages: ["konva", "react-konva"]` (o sumar esos nombres a la lista si W1 ya puso `@excalidraw/excalidraw`). No borres `cacheComponents`, `partialPrefetching` ni `experimental.serverActions.bodySizeLimit`.
- Código propio:
  - `lib/editor/presets.ts`: tamaños predefinidos, como constantes (no los presentes como «oficiales de la red»):
    - `linkedin_post`: 1080×1080 (post cuadrado)
    - `story`: 1080×1920
    - `carousel`: 1080×1080 (una diapositiva; un carrusel de varias páginas queda fuera)
    - `custom`: el usuario indica ancho y alto dentro del límite
  - `lib/editor/schema.ts`: tipo del documento JSON (`version: 1`, `width`, `height`, `background` de color, `layers`). Tipos de capa: `text` (texto, fuente, tamaño, peso, color, alineación), `image` (referencia, no un data-URL enorme), `shape` (`rect`, `ellipse`, `line`: color de relleno y de trazo). Cada capa: `id`, `type`, `x`, `y`, `width`, `height`, `rotation`, `locked` opcional. `sanitizeDocument(raw)` descarta claves ajenas y falla si supera 5 MB o si una imagen viene como data-URL de más de 200 KB (hay que subirla a Storage antes de guardar). `emptyDocument(preset)`.
  - `lib/editor/fonts.ts`: lista fija de fuentes del sistema (`system-ui`, `Georgia`, `Times New Roman`, `Arial`, `Courier New`, `Verdana`). Sin CDN y sin paquetes de fuentes.
  - `lib/editor/colors.ts`: paleta simple más un selector libre hex. Si encaja, puedes partir de los colores del brand kit aprobado; no es obligatorio.
  - `lib/editor/import.ts`: `media_asset` y `gen_output` ya existen en main. Lista imágenes visibles de la Biblioteca y las generadas. No edites `lib/biblioteca/*` ni `lib/generacion/*`; reutiliza helpers existentes (`getMediaContext`, `MEDIA_BUCKET`, `validateMediaFile`, `mediaStoragePath`) importándolos. Si en runtime faltara alguna tabla, el botón «Importar» solo permite subir un archivo al bucket `design-assets`.
  - `lib/editor/export.ts`: convierte el lienzo a PNG o JPG (calidad JPG 0,92) y devuelve un `Blob`. La Server Action lo sube a la Biblioteca como `media_asset` con `origin = 'imported'` (o `'generated'` si parte de una pieza de G1; si dudas, `'imported'`). Si en un entorno de prueba no existiera `media_asset`, cae al bucket `design-assets` y deja un comentario `TODO(O7): conectar con media_asset`.
  - `lib/editor/context.ts` y `lib/modules/editor.ts` con `moduleLink` (`id: 'editor'`, `href: '/espacio/editor'`, `label: 'Editor'`).
  - `app/espacio/editor/` con `page.tsx`, `[id]/page.tsx`, `actions.ts` y un componente cliente `CanvasEditor` cargado con `next/dynamic` y `ssr: false`.
- Navegación: en `lib/nav.ts` añade Editor `/espacio/editor` con `ready: true` (antes de Aprobaciones, sin reordenar el resto ni quitar Pizarra si W1 ya la puso). En `app/espacio/nav.tsx` añade el icono `Shapes` de `lucide-react` para esa ruta.

## Interfaz

Usa el sistema de diseño de U2: Tailwind 4, `components/ui/*` (`PageHeader`, `Button`, `Card`, `Input`, `Dialog`, `EmptyState`, `ErrorState`, `Tabs` si hace falta) y `lucide-react`. No añadas otra librería de UI y no uses Mantine en estas pantallas.

- `/espacio/editor`: lista con `PageHeader` («Editor»), «Nuevo diseño» (elige preset o tamaño), «Mostrar archivados», renombrar y archivar. Textos en español.
- `/espacio/editor/[id]`: lienzo centrado, herramientas propias a un lado, lista de capas al otro. Como en W1, cancela el `max-w-6xl` de `page-content` solo en esta ruta; no cambies `AppShell` para las demás páginas.
  - Añadir texto, imagen y formas; seleccionar; mover; redimensionar y rotar con el `Transformer` de Konva; subir o bajar una capa; bloquear; borrar.
  - Texto: fuente de la lista, tamaño y color. Formas y fondo: color.
  - «Guardar como plantilla» (pide nombre) y «Aplicar plantilla» (sustituye las capas avisando antes, con `Dialog`).
  - «Importar de la biblioteca» y «Importar de lo generado»; también «Subir imagen».
  - Autoguardado con retardo de 1,5 s usando `save_design` y la versión esperada. Indicador «Guardando…», «Guardado» o «Conflicto» con «Recargar».
  - «Exportar PNG» y «Exportar JPG» (vuelven a la Biblioteca o al fallback) y «Descargar JSON» del documento saneado.
  - Solo lectura (`listening` desactivado, sin transformador) para quien no puede escribir.
  - Si el documento supera 5 MB, no guarda y avisa.

## Fuera de alcance

Video, audio, varias diapositivas en un mismo documento, plantillas de la plataforma, tipografías empaquetadas o de una CDN, stock, marca de Canva o de cualquier otro editor, Polotno, aplicar el brand kit de B1 de forma automática (puede quedar para después), colaboración en tiempo real, SVG, PDF e impresión.

## Criterios de aceptación (criterio de terminado)

El owner crea un diseño 1080×1080, añade texto, una forma y una imagen, los mueve, redimensiona y rota, guarda, recarga y ve lo mismo. Guarda una plantilla y la aplica en otro diseño. Exporta PNG y JPG a la Biblioteca. Descarga el JSON. El viewer lo ve sin editar. La sección Editor aparece en la barra lateral y abre. Lint, typecheck, test y build en verde, y `next build` no falla por Konva.

## Pruebas obligatorias

- Unitarias: `presets.ts` (los tres tamaños y el límite de custom), `schema.ts` (sanea, rechaza más de 5 MB, rechaza data-URL grandes, conserva solo capas conocidas), `fonts.ts` (la lista no está vacía y no incluye URLs).
- `tests/e2-editor.test.ts`, al estilo de `tests/rls-roles.test.ts`. Usa los usuarios y el workspace del seed existente; crea sus filas con ids únicos con la service role y las borra al terminar. No hace falta añadir filas a `supabase/seed.sql`.
  1. Owner y employee: CRUD de `design` y de `design_template`; `version` sube al cambiar `document`.
  2. `save_design` con versión vieja lanza `version_conflict`.
  3. Contractor: edita solo un diseño asignado (la prueba crea el `access_grant`), no crea ni borra diseños y no ve plantillas.
  4. Viewer: lee su alcance y no escribe.
  5. Otro workspace: 0 filas.
  6. Agente con scope `read`: lee diseños y no escribe; 0 plantillas.
  7. Un `document` sin `layers` o de más de 5 MB falla el check.
  8. Crear y borrar diseño o plantilla deja `audit_event`.
