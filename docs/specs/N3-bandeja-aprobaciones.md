# N3 — Bandeja de Aprobaciones

- Módulo: Núcleo
- Agente / modelo: Claude Code / Sonnet 5.5
- Depende de: N1b
- Cuándo: sábado noche (se fusiona el domingo, sesión 4)
- Te necesita: aprobar el PR en la sesión 4

## Objetivo

Pantalla para ver una propuesta con antes y después, aprobarla o rechazarla, y dejar auditoría. Puede aprobar el dueño o un miembro con `approval_delegation` vigente para ese tipo. Un empleado sin delegación no puede.

## Archivos a tocar

- `app/` ruta de Aprobaciones
- Servicios o actions que llaman a Supabase con la sesión del usuario (RLS aplica)
- Registro en `audit_event` al aprobar o rechazar
- Una propuesta de prueba en seed, si no existe

No implementes la pantalla Equipo (N6) ni `propose_change` por MCP (M3).

## Criterio de terminado

Una propuesta de prueba se aprueba y queda en auditoría. Un empleado sin delegación no puede aprobar. El agente no fusiona.
