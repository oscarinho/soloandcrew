# C3b — Tareas y seguimientos con fecha, y vista Hoy

- Módulo: CRM y tareas
- Agente / modelo: Claude Code / sonnet (corrida larga)
- Depende de: C2
- Te necesita: solo fusionar y `npx supabase db push --remote`

## Objetivo

Una tarea tiene un solo registro. Se ve en Hoy, en la lista y en el tablero, y puede colgar de un contacto u oportunidad como seguimiento.

## Alcance

- Migración nueva `task`:
  - Columnas: `id`, `workspace_id`, `title` (obligatorio), `notes`, `status` enum `task_status` (`pendiente`, `en_curso`, `hecho`, default `pendiente`), `due_on date` (tarea de día completo, fecha local), `assignee_membership_id` (FK compuesta a membership), `contact_id`, `opportunity_id` y `company_id` (FK compuestas), `completed_at`, `created_by` y fechas.
  - Triggers: copia `company_id` desde la oportunidad o el contacto si viene vacío; pone `completed_at` al pasar a `hecho` y lo limpia si vuelve atrás.
- RLS:
  - Usa el mismo alcance que C1 (`private.crm_can_read` / `crm_can_write` con `company_id`), y además el asignado ve y actualiza sus propias tareas.
  - El viewer solo lee.
  - Los agentes solo leen con scope `read`.
  - DELETE: owner o employee.
  - GRANT explícitos y auditoría como en C1.
- `lib/dates.ts`: funciones puras para «hoy» en la zona del perfil (`profile.timezone`), inicio de semana en lunes y rangos de días.
- `/espacio` pasa a ser **Hoy**: secciones Vencidas, Hoy y Próximos 7 días (tareas no hechas), y el número de tareas sin fecha. Botón «Hecha» y enlace a la ficha del contacto u oportunidad.
- `/espacio/tareas`: lista con filtros por estado y vista tablero de tres columnas (Pendiente, En curso, Hecho) con selector de estado. Alta y edición con Server Actions.
- En la ficha de contacto y de oportunidad (C2): botón «Nuevo seguimiento» que crea una tarea enlazada.
- `lib/nav.ts`: Hoy y Tareas pasan a `ready: true`.
- Seed: tareas vencida, de hoy y futura sobre 0211 y 0212, y una asignada al contractor sin empresa.

## Fuera de alcance

Recordatorios por correo o push, tareas recurrentes, arrastrar tarjetas, calendario (K1).

## Criterios de aceptación (criterio de terminado)

Una tarea creada desde un contacto con fecha de hoy aparece en Hoy. Al marcarla hecha desaparece de Hoy y aparece en la columna Hecho. El contractor solo ve tareas de su empresa o asignadas a él.

## Pruebas obligatorias

- Unitarias de `lib/dates.ts`: a las 2026-11-28T03:00Z en America/Guayaquil todavía es el 27; la semana empieza en lunes; cambio de mes.
- `tests/c3b-tasks-rls.test.ts`: alcance del contractor y del asignado, el viewer no escribe, `completed_at` se pone y se limpia, y `company_id` se hereda del contacto.
