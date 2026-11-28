# N1b — RLS por rol

- Módulo: Núcleo
- Agente / modelo: Claude Code / Opus 5.5 o `opusplan`
- Depende de: N1
- Cuándo: sábado, tras fusionar N1
- Te necesita: aprobar el PR en la sesión 3

## Objetivo

Funciones `is_member`, `has_role` y `can_access`, y políticas en cada tabla según `docs/specs/G4-matriz-permisos.md`. Quitar el acceso: `membership.status = revoked` y revocar `agent_grant` de ese miembro; la siguiente consulta no devuelve filas.

## Archivos a tocar

- Nueva migración (`supabase migration new rls_por_rol`). No edites la migración ya fusionada de N1.
- Políticas en todas las tablas de N1.
- Ajustes mínimos de `supabase/seed.sql` solo si hacen falta para demostrar un `contractor` aislado.
- Tipos solo si cambia el esquema (no debería).

No construyas la bandeja (N3) ni las pruebas completas (N4).

## Criterio de terminado

Un freelancer solo ve su cliente o proyecto. Solo lectura no escribe. Un miembro revocado no ve nada en la siguiente consulta. El PR no lo fusiona el agente.
