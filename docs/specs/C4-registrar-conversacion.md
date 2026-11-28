# C4 — Registrar una conversación con siguiente paso

- Módulo: CRM y tareas
- Agente / modelo: Claude Code / sonnet (corrida larga)
- Depende de: C3b
- Te necesita: solo fusionar y `npx supabase db push --remote`

## Objetivo

En un solo paso: persona, resultado y siguiente paso. Si el siguiente paso tiene fecha, aparece en Hoy.

## Alcance

- Migración nueva con la RPC `public.log_interaction(...)`:
  - Entrada: `p_contact uuid`, `p_summary text`, `p_outcome text`, `p_evidence text`, `p_opportunity uuid default null`, `p_stage public.opportunity_stage default null`, `p_complete_task uuid default null`, `p_next_title text default null` y `p_next_due date default null`. Devuelve `jsonb` con los ids creados.
  - **`security invoker`** con `set search_path = ''`: la RLS de C1 y C3b decide los permisos. No uses `security definer`.
  - En una transacción:
    1. Inserta la `interaction`.
    2. Si llega `p_stage`, actualiza la oportunidad (Perdida exige motivo: usa `p_outcome`).
    3. Si llega `p_complete_task`, la marca `hecho`; debe ser del mismo contacto u oportunidad, o falla.
    4. Si llega `p_next_title`, crea la tarea enlazada al contacto y a la oportunidad.
  - Valida que la oportunidad y la tarea son del mismo workspace y del mismo contacto.
  - `revoke` a `public` y `anon`; `grant execute` a `authenticated`.
- UI:
  - Formulario «Registrar conversación» en la ficha de contacto: resultado, tipo de evidencia (Observado, Lo dijo el contacto, Medido), oportunidad opcional, etapa opcional, cerrar el seguimiento abierto y siguiente paso con fecha.
  - Acceso rápido desde Hoy: «Registrar conversación» con buscador de contacto.

## Fuera de alcance

Propuestas de agentes para registrar conversaciones, importar correos o mensajes.

## Criterios de aceptación (criterio de terminado)

Registrar una conversación con siguiente paso para mañana crea la conversación, cierra el seguimiento anterior y deja la nueva tarea en Próximos 7 días. Si algo falla, no queda nada a medias.

## Pruebas obligatorias

`tests/c4-log-interaction.test.ts`:

1. El owner registra y se crean la conversación y la tarea, y se cierra la anterior.
2. El contractor fuera de su empresa recibe error y no se crea nada (cuenta filas antes y después).
3. El viewer recibe error.
4. Una tarea de otro contacto en `p_complete_task` falla.
5. Perdida sin resultado falla.

Más pruebas unitarias del parser del formulario.
