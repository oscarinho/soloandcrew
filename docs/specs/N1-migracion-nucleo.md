# N1 — Migración núcleo multiusuario

- Módulo: Núcleo
- Agente / modelo: Claude Code / `opusplan`
- Depende de: C3, G4
- Cuándo: sábado, tras fusionar C3
- Te necesita: aprobar el PR en la sesión 2

## Objetivo

Crear las tablas del Núcleo y datos de prueba con un usuario por rol. Aún no implementes las políticas de N1b (puedes dejar RLS activado y políticas temporales de servicio, o ninguna política permisiva de más: N1b las escribe en una migración nueva).

## Archivos a tocar

- Una migración nueva con `supabase migration new nucleous_multiusuario` (o nombre equivalente)
- Tablas: `workspace`, `membership` (`role`: `owner` | `employee` | `contractor` | `viewer`; `status`: `invited` | `active` | `revoked`), `invitation`, `access_grant` (`resource_type`, `resource_id`), `approval_delegation`, `change_proposal`, `audit_event` (persona o agente, miembro, concesión), `agent_grant` (`on_behalf_of`)
- `supabase/seed.sql`: un usuario activo por rol, un `contractor` con un recurso asignado y otro sin asignar, una delegación de prueba, un `agent_grant` por miembro
- `lib/supabase/types.ts` regenerado
- La matriz está en `docs/specs/G4-matriz-permisos.md`. Léela; no la reescribas.

No crees la pantalla Equipo (N6) ni las políticas finales (N1b).

## Criterio de terminado

`supabase db reset` pasa. Hay datos de prueba con un usuario por rol. Tipos subidos. Revisión de Codex sin bloqueantes. El agente no fusiona.
