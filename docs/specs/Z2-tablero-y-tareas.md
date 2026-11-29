# Z2 — Tarjetas del tablero enlazadas con Tareas

- Módulo: Tableros
- Agente / modelo: Claude Code / sonnet (corrida larga)
- Depende de: main con O7 (O7 deja Tableros en la barra lateral). No depende de F1, N5, G2 ni C5 en lo funcional; en la cola va después de C5 solo por el apilado.
- Migración: nueva. Créala con `npx supabase migration new tablero_tareas` y **no la renombres**: el CLI le pone la hora UTC actual. Comprueba que su prefijo es mayor que el de la última migración de la base (`ls supabase/migrations | tail -1`); si no lo es, renómbrala a ese prefijo más un minuto. Nunca uses fechas futuras (desde S1, revisión C4).
- Te necesita: fusionar y después `npx supabase db push --remote --dry-run` y luego `npx supabase db push --remote` (sin `--include-all`).

## Objetivo

Hoy Tableros (Z1) y Tareas/Hoy (C3b) viven separados: una tarjeta con fecha no aparece en Hoy y una tarea no se ve en el tablero. Esta tarjeta permite convertir una tarjeta en tarea (o enlazarla con una existente), de modo que su fecha y estado salgan en Hoy y en Tareas, y el tablero muestre si la tarea ya está hecha. Es lo que O7 dejó fuera de alcance («tarjeta de tablero con tarea de C3b»).

## Alcance

- Desde S1 toda función nueva nace **sin** `execute`: da `grant execute … to authenticated` explícito a cada función que llame la app o una política RLS (también a los helpers de `private` usados en políticas), y nunca a `anon`. El job `db` corre `supabase test db` (`supabase/tests/privilegios.sql`) y falla si una función de `public` queda ejecutable por `anon` o si una `security definer` no fija `search_path = ''`.

Migración nueva:

- `alter table public.board_card add column task_id uuid` con FK compuesta `foreign key (workspace_id, task_id) references public.task (workspace_id, id) on delete set null (task_id)` y `unique (task_id)` parcial (`where task_id is not null`): una tarea se enlaza a lo sumo con una tarjeta. Índice `(workspace_id, task_id)`.
- `public.board_card_create_task(p_card uuid) returns uuid` (`security invoker`, `set search_path = ''`): crea una `task` con el título de la tarjeta, `due_on` de la tarjeta y `notes` = descripción (recortada a 2000), la enlaza y devuelve el id. Si la tarjeta ya tiene tarea, devuelve la existente. Respeta RLS de `task` y `board_card` (corre como el usuario): un contractor sin permiso de crear tareas recibe el error de RLS, que la UI traduce. Auditoría `board_card.task_link`.
- `public.board_card_link_task(p_card uuid, p_task uuid)` y `public.board_card_unlink_task(p_card uuid)`: enlazar con una tarea existente del mismo workspace o quitar el enlace (no borra la tarea). `security invoker`. EXECUTE a `authenticated`.
- Sin triggers que sincronicen fechas en los dos sentidos: la tarea es la fuente de verdad de fecha y estado una vez enlazada.
- `lib/supabase/types.ts` con la columna y las funciones (formato del generador; si no puedes, CI lo corrige).

Código:

- `lib/tableros/task-link.ts` (puro): `cardTaskBadge(task)` → `{ label: 'Pendiente' | 'En curso' | 'Hecha', tone }` y `effectiveDue(card, task)` (la fecha de la tarea si está enlazada, si no la de la tarjeta).
- `app/espacio/tableros/[id]/page.tsx`: al cargar las tarjetas, trae las tareas enlazadas en un solo `select … in (ids)` (RLS filtra; si el usuario no ve la tarea, la tarjeta muestra «Tarea enlazada» sin datos).
- `app/espacio/tableros/[id]/kanban.tsx` y `actions.ts`: en la tarjeta, chip con el estado de la tarea y su fecha; en el detalle/edición de la tarjeta, «Crear tarea», «Enlazar con tarea…» (select de tareas pendientes recientes, máx. 50) y «Quitar enlace», y un enlace «Ver en Tareas» (`/espacio/tareas`). Solo quien puede editar tarjetas ve los botones.
- `app/espacio/tareas/` y Hoy: **no cambies esas pantallas** en esta tarjeta (las tareas creadas ya aparecen ahí por ser tareas normales). Si quieres mostrar «Desde tablero X» en la tarea, déjalo anotado en el PR para otra tarjeta.

## Archivos propios

`supabase/migrations/<timestamp>_tablero_tareas.sql`, `lib/supabase/types.ts`, `lib/tableros/task-link.ts`, `app/espacio/tableros/[id]/page.tsx`, `app/espacio/tableros/[id]/kanban.tsx`, `app/espacio/tableros/actions.ts`, `tests/z2-*.test.ts`, `e2e/tablero-tareas.spec.ts` (opcional).

No toques: `app/espacio/tareas/**` (su `ui.tsx` está en el PR #33), `app/espacio/page.tsx`, `app/globals.css`, `app/layout.tsx`, `components/ui/**`, `components/shell/**`, `app/espacio/nav.tsx`, `lib/nav.ts`, migraciones existentes, `package.json`.

## Fuera de alcance

Sincronizar mover-de-lista con el estado de la tarea, crear tarjetas desde Tareas, asignar responsables desde el tablero, enlazar con contactos u oportunidades, notificaciones.

## Criterios de aceptación (criterio de terminado)

En un tablero, el owner pulsa «Crear tarea» en una tarjeta con fecha de hoy: la tarea aparece en Hoy; al marcarla «Hecha» en Hoy, la tarjeta muestra «Hecha». «Quitar enlace» deja la tarea intacta. Borrar la tarea deja la tarjeta sin enlace. El viewer ve el chip pero no los botones. Lint, typecheck, test y build en verde; jobs `check` y `db` en verde.

## Pruebas obligatorias

- `tests/z2-task-link-unit.test.ts`: `cardTaskBadge` (los tres estados y tarea no visible), `effectiveDue`.
- `tests/z2-tablero-tareas.test.ts` al estilo de `tests/z1-tableros.test.ts` (JWT firmados, `describe.skipIf` sin `SUPABASE_TEST_*`; filas propias con ids únicos, borradas al final):
  1. Owner: `board_card_create_task` crea la tarea con título y fecha de la tarjeta y la enlaza; llamarla otra vez devuelve la misma.
  2. Una tarea no se puede enlazar a dos tarjetas (`unique`).
  3. Enlazar con una tarea de otro workspace falla (FK compuesta).
  4. Borrar la tarea pone `task_id` en null.
  5. Viewer y agente no enlazan ni crean.
  6. `audit_event` registra `board_card.task_link`.
