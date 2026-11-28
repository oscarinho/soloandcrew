# N4 — Pruebas de RLS por rol y de aprobaciones

- Módulo: Núcleo
- Agente / modelo: Codex / GPT-6.1 Sol (Cloud)
- Depende de: N1b
- Cuándo: sábado noche (se fusiona el domingo, sesión 4)
- Te necesita: aprobar el PR en la sesión 4

## Objetivo

Automatizar la matriz de G4. Las escribe quien no escribió las políticas. Si una prueba falla, no «arregles» relajando RLS: describe el fallo en el PR.

## Archivos a tocar

- Pruebas nuevas (por ejemplo `tests/rls-roles.test.ts` o el directorio de test que deje C3)
- `docs/specs/G4-matriz-permisos.md` (solo lectura: implementa sus 8 casos)
- `supabase/seed.sql` solo si falta un usuario o grant para un caso

No cambies funciones ni políticas de N1b.

## Criterio de terminado

Los 8 casos de G4 corren en CI y fallan si se rompe el aislamiento. El agente no fusiona.
