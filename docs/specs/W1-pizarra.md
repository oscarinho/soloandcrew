# W1 — Pizarra (tipo Miro, con Excalidraw)

- Módulo: Pizarra
- Agente / modelo: Claude Code / sonnet (corrida larga)
- Depende de: main actual (U2, I1 y el resto ya fusionados). En esta cola no depende de otra tarjeta.
- Migración: nueva, con `npx supabase migration new pizarra`. El timestamp tiene que ser posterior a `20261129020000` (última migración ya en main: `20261129020000_importar_contactos.sql`). Si la creas a mano, usa exactamente `supabase/migrations/20261129030000_pizarra.sql`.
- Te necesita: fusionar y, después, ejecutar primero `npx supabase db push --remote --dry-run` y, si la lista es la esperada, `npx supabase db push --remote`.

## Objetivo

Pizarras infinitas para dibujar, hacer esquemas y pegar ideas, guardadas en la base de datos del espacio. Usa el editor de código abierto Excalidraw (licencia MIT) en lugar de construir uno.

## Alcance

Migración nueva, todo con prefijo `whiteboard`:

- Tabla `whiteboard`: `id`, `workspace_id`, `title` (1 a 160), `scene jsonb not null default '{"elements":[],"appState":{},"files":{}}'` con check de que es un objeto con las claves `elements` (arreglo), `appState` (objeto) y `files` (objeto) y `pg_column_size(scene) <= 5242880`, `version int not null default 1`, `archived_at`, `created_by` (default `auth.uid()`), `updated_by`, `created_at`, `updated_at` y `unique (workspace_id, id)`. Un trigger BEFORE UPDATE sube `version` en 1 cuando cambia `scene`.
- RLS (la pizarra es el recurso compartible, tipo `project`):
  - SELECT: `public.can_access(workspace_id, 'project', id)` y `private.agent_allows(workspace_id, 'read')`.
  - INSERT y DELETE: solo owner y employee, no agente.
  - UPDATE: owner y employee, y contractor dentro de una pizarra asignada; no viewer, no agente (USING y WITH CHECK).
- `public.save_whiteboard(p_id uuid, p_expected_version int, p_scene jsonb) returns int` (`security invoker`, `set search_path = ''`): actualiza `scene` y `updated_by` solo si `version = p_expected_version` y devuelve la versión nueva. Si no coincide, lanza `errcode '40001'` con el mensaje `version_conflict`. EXECUTE a `authenticated`.
- Auditoría: `whiteboard.create` y `whiteboard.delete` con trigger `security definer` (`set search_path = ''`).
- GRANT explícitos a `authenticated` y `service_role` y el mismo `revoke` de privilegios no usados que `20261128150000_grants_data_api.sql`. `anon` nada.
- `lib/supabase/types.ts` con el esquema nuevo (formato exacto del generador; si no puedes regenerar en local, déjalo y CI lo corrige).
- Dependencia nueva: `@excalidraw/excalidraw` en la versión exacta `0.18.1` (MIT; peer `react` y `react-dom` `^17.0.2 || ^18.2.0 || ^19.0.0`, compatible con React 19.3.0 del repo; sigue siendo la última estable). Instálala con `npm install --save-exact @excalidraw/excalidraw@0.18.1`. No añadas otra librería.
- Código propio:
  - `lib/pizarra/scene.ts`: `sanitizeScene(raw)` conserva solo `elements`, `files` y de `appState` solamente `viewBackgroundColor`, `gridSize` y `theme`, elimina `collaborators` y elementos borrados antiguos, y falla si el JSON supera 5 MB; `emptyScene()`.
  - `lib/pizarra/context.ts`.
  - `lib/modules/pizarra.ts` con `moduleLink` (`id: 'pizarra'`, `href: '/espacio/pizarra'`, `label: 'Pizarra'`), al estilo de `lib/modules/biblioteca.ts`.
  - `app/espacio/pizarra/` con `page.tsx`, `[id]/page.tsx`, `actions.ts` y un componente cliente `Editor` cargado con `next/dynamic` y `ssr: false`. Importa `@excalidraw/excalidraw/index.css`.
  - Las fuentes de Excalidraw se sirven desde el propio sitio: copia la carpeta `fonts` del paquete (`node_modules/@excalidraw/excalidraw/dist/prod/fonts`) a `public/excalidraw/fonts` y fija `window.EXCALIDRAW_ASSET_PATH = "/excalidraw/"` antes de montar el editor. El editor no debe pedir recursos a una CDN. Si `public/` no existe, créala.
  - Si Next 16 exigiera `transpilePackages` para el paquete, añade solo `@excalidraw/excalidraw` a `next.config.ts` sin quitar `cacheComponents`, `partialPrefetching` ni `experimental.serverActions.bodySizeLimit`.
- Navegación: en `lib/nav.ts` añade Pizarra `/espacio/pizarra` con `ready: true` (colócala antes de Aprobaciones, sin reordenar el resto). En `app/espacio/nav.tsx` añade el icono `Pencil` de `lucide-react` para esa ruta.

## Interfaz

Usa el sistema de diseño de U2: Tailwind 4 ya configurado, `components/ui/*` (`PageHeader`, `Button`, `Card`, `Input`, `Dialog`, `EmptyState`, `ErrorState`) y `components/shell`. Textos en español. No añadas otra librería de UI (no uses Mantine en estas pantallas).

- `/espacio/pizarra`: lista con `PageHeader` («Pizarra»), «Nueva pizarra», renombrar, archivar, borrar (confirmación con `Dialog`) y la fecha de la última edición. `EmptyState` si no hay pizarras. `ErrorState` si falla la carga.
- `/espacio/pizarra/[id]`: el editor a pantalla amplia bajo la cabecera del shell. El `main` de `AppShell` trae `page-content` y `max-w-6xl`: en esta ruta (un layout local o clases en la página) cancela ese límite para que el lienzo use el ancho disponible. No cambies `components/shell/app-shell.tsx` para el resto de páginas.
  - Autoguardado con retardo de 2 segundos usando `save_whiteboard` y la versión esperada. Indicador «Guardando…», «Guardado» o «Conflicto».
  - Si hay conflicto (otra pestaña guardó antes), muestra un aviso con «Recargar» y no sobrescribe.
  - Botones «Exportar PNG» y «Exportar SVG» con las funciones de exportación de Excalidraw.
  - Modo solo lectura (`viewModeEnabled`) para quien no puede escribir.
  - Si la escena supera 5 MB, no guarda y avisa: «La pizarra es demasiado grande».
- Interfaz de Excalidraw en español (`langCode="es-ES"`).

## Fuera de alcance

Colaboración en tiempo real, cursores de otras personas, historial de versiones, plantillas, enlazar con tareas o documentos, imágenes en la Biblioteca (las imágenes pegadas van dentro de la escena y cuentan para el límite), compartir por enlace público, cambiar la paleta o la tipografía de U2.

## Criterios de aceptación (criterio de terminado)

El owner crea una pizarra, dibuja, cierra la pestaña y al reabrir ve lo mismo. Exporta PNG y SVG. Dos pestañas editando: la segunda en guardar ve el aviso de conflicto. El viewer la ve sin poder editar. La sección Pizarra aparece en la barra lateral y abre. Lint, typecheck, test y build en verde, y `next build` no falla por el paquete.

## Pruebas obligatorias

- Unitarias: `scene.ts` (conserva lo debido, elimina `collaborators`, rechaza más de 5 MB, JSON mal formado, `appState` con claves ajenas).
- `tests/w1-pizarra.test.ts`, al estilo de `tests/rls-roles.test.ts` (JWT firmados, `describe.skipIf` sin `SUPABASE_TEST_*`). Usa los usuarios y el workspace del seed existente; crea sus filas con ids únicos con la service role y las borra al terminar. No hace falta añadir filas a `supabase/seed.sql`.
  1. Owner y employee: CRUD; la versión sube en cada cambio de `scene`.
  2. `save_whiteboard` con versión vieja lanza `version_conflict`.
  3. Contractor: edita solo una pizarra asignada (la prueba crea el `access_grant`) y no crea ni borra.
  4. Viewer: lee su alcance y no escribe.
  5. Otro workspace: 0 filas.
  6. Agente con scope `read`: lee y no escribe.
  7. Un `scene` sin `elements` o de más de 5 MB falla el check.
  8. Crear y borrar deja `audit_event`.
