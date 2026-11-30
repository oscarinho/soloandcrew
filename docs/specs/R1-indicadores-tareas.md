# R1 — Indicadores de tareas: tiempo de ciclo, ritmo semanal, límite en curso y valor

- Módulo: Tareas y Hoy (piloto)
- Decidido por Óscar (30 nov 2026): entra **antes del piloto**. El límite de tareas en curso **solo avisa**, nunca bloquea, y vale 3 por defecto.
- Agente / modelo: Claude Code / sonnet (corrida larga)
- Depende de: C3b (tabla `task`, ya en main). En la cola va después de Z2, solo por el apilado: las dos tocan `task` y `lib/supabase/types.ts`. En `run-cards.sh`, `dep_of R1 = C3b`: si Z2 se bloquea, R1 sigue igual.
- Migración: nueva. Créala con `npx supabase migration new indicadores_tareas` y **no la renombres**: el CLI le pone la hora UTC actual. Comprueba que su prefijo es mayor que el de la última migración de la base (`ls supabase/migrations | tail -1`); si no lo es, renómbrala a ese prefijo más un minuto. Nunca uses fechas futuras (desde S1, revisión C4).
- Te necesita: fusionar y después, en `main` actualizado, `npx supabase db push --remote --dry-run` y, si solo lista esta migración, `npx supabase db push --remote` (sin `--include-all`).

## Objetivo

Que Óscar vea su ritmo real sin la burocracia de Scrum: cuántos días tarda en terminar una tarea, cuántas termina por semana, si tiene demasiadas abiertas y cuánto de lo terminado fue trabajo que vende. Todo sobre `task` (lo que alimenta Hoy y Tareas, y que Z2 enlaza con el tablero), no sobre `board_card`.

## Alcance

- Desde S1 toda función nueva nace **sin** `execute`: da `grant execute … to authenticated` explícito a cada función que llame la app o una política RLS (también a los helpers de `private` usados en políticas), y nunca a `anon`. El job `db` corre `supabase test db` (`supabase/tests/privilegios.sql`) y falla si una función de `public` queda ejecutable por `anon` o si una `security definer` no fija `search_path = ''`.

Migración nueva (`set search_path = ''` en todo):

- `create type public.task_value as enum ('vende', 'construye', 'mantiene')`.
- `alter table public.task add column value_tag public.task_value` (nullable) y `add column started_at timestamptz`. Índice `(workspace_id, completed_at)` donde `completed_at is not null`.
- Trigger nuevo `task_stamp_started_at` (`before insert or update of status`, función `private.task_stamp_started_at()`, `security invoker`, `revoke all … from public, anon, authenticated`): al pasar a `en_curso` con `started_at` nulo pone `now()`; al volver a `pendiente` lo deja en `null`; al pasar a `hecho` lo conserva. **No edites** `private.task_before_write` ni la migración de C3b. El nombre `task_stamp_started_at` ordena después de `task_before_write`: compruébalo con una prueba.
- `alter table public.profile add column wip_limit smallint not null default 3 constraint profile_wip_limit_range check (wip_limit between 1 and 20)`. Las políticas de U1 ya dejan a cada usuario editar solo su fila: no las cambies.
- `public.task_metrics(p_workspace uuid, p_weeks int default 8) returns jsonb` (`security invoker`, `stable`). Corre con la RLS de quien llama: un contractor solo mide lo que ve. Valida `p_weeks between 1 and 26` (si no, `errcode '22023'`). Usa la zona de `profile.timezone` de `auth.uid()`, o `America/Guayaquil` si no la tiene. Devuelve:
  - `throughput`: arreglo de `{week_start: 'AAAA-MM-DD', done: int}` de las `p_weeks` semanas ISO (lunes) que terminan en la actual, con ceros incluidos.
  - `cycle_days`: `{median, p85, n}` sobre las tareas con `completed_at` en la ventana, con `extract(epoch from completed_at - coalesce(started_at, created_at)) / 86400`, redondeado a 1 decimal; `null` si `n = 0`.
  - `wip`: `{in_progress, limit}`, con las tareas `en_curso` asignadas a la membresía del llamante en ese workspace (o sin asignar y `created_by = auth.uid()`), y el `wip_limit` de su perfil.
  - `value_4w`: `{vende, construye, mantiene, sin_valor}`, conteo de lo terminado en las últimas 4 semanas.
  - `grant execute … to authenticated`; `revoke all … from public, anon`.
- `lib/supabase/types.ts` con lo nuevo (formato del generador; si no puedes regenerar, CI lo corrige).

Código:

- `lib/tasks/metrics.ts` (puro): `median`, `percentile(values, 0.85)`, `isoWeekStart(date, tz)`, `wipState(inProgress, limit)` → `'ok' | 'al_limite' | 'excedido'`, `valueShare(value_4w)` → % de «vende» (0 si no hay datos), y `parseMetrics(json)` con zod, que rechaza formas inesperadas.
- `lib/tasks/validation.ts`: acepta `value_tag` opcional (`vende`, `construye`, `mantiene` o vacío).
- `app/espacio/tareas/ui.tsx` y `actions.ts`: selector «Valor» al crear y editar, y chip en la fila. Al mover a «En curso», si `wipState` da `excedido`, se guarda igual y se muestra el aviso «Tienes N tareas en curso (tu límite es L)». **No bloquea.**
- `app/espacio/tareas/indicadores/page.tsx`: `PageHeader` («Indicadores») con cuatro `Card`:
  - «Terminadas por semana», con barras hechas con `div` y anchos en %, sin librería de gráficos.
  - «Tiempo de ciclo», con la mediana y el p85 en días y el texto «sobre N tareas».
  - «En curso», N de L, con un `Badge` según `wipState`.
  - «Valor (4 semanas)», con el % que vende y los conteos.

  Si no hay datos, `EmptyState` («Termina tu primera tarea para ver indicadores»). Si falla, `ErrorState`. Enlace desde Tareas («Ver indicadores»).
- `app/espacio/page.tsx` (Hoy): si `wipState` es `excedido`, una línea de aviso arriba con el enlace a Indicadores. Nada más en Hoy.
- `app/espacio/ajustes/page.tsx` y `actions.ts`: campo «Límite de tareas en curso» (1 a 20) en el perfil.

## Archivos propios

`supabase/migrations/<timestamp>_indicadores_tareas.sql`, `lib/supabase/types.ts`, `lib/tasks/metrics.ts`, `lib/tasks/validation.ts`, `lib/tasks/queries.ts` (solo añadir columnas a `TASK_COLUMNS`), `app/espacio/tareas/**`, `app/espacio/page.tsx` (solo el aviso), `app/espacio/ajustes/page.tsx`, `app/espacio/ajustes/actions.ts`, `tests/r1-*.test.ts`.

No toques: `app/globals.css`, `app/layout.tsx`, `components/ui/**`, `components/shell/**`, `app/espacio/nav.tsx`, `lib/nav.ts`, migraciones existentes, `package.json`, `app/espacio/tableros/**`.

## Fuera de alcance

Puntos de historia, sprints, burndown, gráficos con librería, indicadores por cliente o por persona del equipo, bloquear al superar el límite, indicadores de `board_card` sin tarea, exponer las métricas por MCP (vendrá con otra tarjeta).

## Criterios de aceptación (criterio de terminado)

El owner crea tres tareas, pasa dos a «En curso» y termina una con valor «vende». En Indicadores ve 1 terminada esta semana, el tiempo de ciclo calculado desde que la empezó, «En curso 1 de 3» y 100 % «vende». Con el límite en 1 y dos tareas en curso, Hoy y Tareas muestran el aviso y aun así deja guardar. Un contractor solo cuenta las tareas que ve. Lint, typecheck, test y build en verde, y jobs `check` y `db` en verde.

## Pruebas obligatorias

- `tests/r1-metrics-unit.test.ts`: `median` y `percentile` (vacío, 1 elemento, pares e impares), `isoWeekStart` en `America/Guayaquil` alrededor de la medianoche del domingo, `wipState` en los tres estados, `valueShare` con ceros y `parseMetrics` que rechaza JSON mal formado.
- `tests/r1-indicadores.test.ts` al estilo de `tests/c3b-tasks-rls.test.ts` (`describe.skipIf` sin `SUPABASE_TEST_*`):
  1. Pasar a `en_curso` fija `started_at`; volver a `pendiente` lo borra; `hecho` lo conserva y fija `completed_at`.
  2. `task_metrics` cuenta la tarea terminada en la semana correcta (zona del perfil) y calcula el ciclo con `coalesce(started_at, created_at)`.
  3. `p_weeks = 0` y `p_weeks = 27` fallan con `22023`.
  4. Un contractor recibe métricas solo de sus tareas o clientes asignados; un viewer no ve tareas de otros fuera de su alcance.
  5. `anon` no puede ejecutar `task_metrics` (sale en `privilegios.sql`).
  6. `wip_limit` fuera de 1 a 20 falla; un usuario no cambia el `wip_limit` de otro.
  7. Un agente (JWT con `agent_grant_id`) no puede escribir `value_tag` ni `started_at`.
