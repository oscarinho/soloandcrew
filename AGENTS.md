# Solo & Crew

App para una compañía que arranca con una persona y puede sumar empleados, freelancers o proveedores. Stack: Next.js (App Router) + TypeScript + Supabase (Postgres, Auth, RLS) + Vercel. El dueño (Óscar) es el único que fusiona a `main`.

## Carpetas

```
app/                  # App Router: páginas y app/api/v1
lib/supabase/         # clientes server/browser y tipos generados
lib/auth/             # sesión y helpers de rol
supabase/migrations/  # SQL versionado
supabase/seed.sql     # datos de prueba (un usuario por rol)
docs/specs/           # una spec por tarjeta
.github/workflows/    # CI
```

## Comandos

```bash
npm run dev
npm run lint
npm run typecheck
npm test
supabase start
supabase db reset
supabase migration new <nombre>
supabase gen types typescript --schema public > lib/supabase/types.ts
```

CI regenera types.ts y falla si difiere; si falla, baja el artefacto types-generated de la corrida (gh run download <run-id> -n types-generated) y cópialo a lib/supabase/types.ts.

Variables: `.env.example` documenta `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Nunca subas `.env.local` ni service role.

## Flujo Git

- Rama `card/<ID>-<slug>` (ejemplo: `card/C3-esqueleto-ci`). Un PR por tarjeta.
- Título `[ID] …`. Cuerpo: cómo probarlo, enlace de la vista previa de Vercel, `Closes #<n>` si hay issue.
- Nunca hagas push a `main` ni fusiones el PR. Óscar fusiona.
- Antes de abrir el PR: `lint`, `typecheck` y pruebas en verde.

## Base de datos y seguridad

- Cambios de esquema solo con `supabase migration new`. No edites una migración ya fusionada.
- Toda tabla con datos de usuario lleva RLS. Funciones comunes: `is_member`, `has_role`, `can_access`.
- Tras cambiar el esquema, regenera y sube `lib/supabase/types.ts`.
- Roles: `owner`, `employee`, `contractor` (freelancer o proveedor, solo clientes o proyectos asignados), `viewer` (solo lectura). Estado de membresía: `invited`, `active`, `revoked`.
- Un agente actúa en nombre de un miembro (`agent_grant.on_behalf_of`) y nunca puede más que ese miembro ni más que su concesión.
- Nada se envía, publica ni cobra sin aprobación del dueño o de quien tenga esa aprobación delegada. Cobros y pagos no se delegan.
- Nunca escribas secretos, tokens ni llaves en código, issues, PRs o logs.

## Revisión

Bloqueante: RLS ausente, secreto expuesto, migración destructiva, falta de prueba de aislamiento, agente con más permisos que su miembro.

## Ahorro de contexto

- Lee `AGENTS.md` y solo `docs/specs/<ID>-*.md` de tu tarjeta, más los archivos que esa spec nombra. No leas el repo entero.
- No reescribas lo que ya funciona. No reformatees archivos ajenos a la tarjeta.
- Planifica en pocas líneas y luego edita. Respuestas cortas: qué cambió, cómo probarlo, enlace del PR.
- Una tarjeta por sesión. Al terminar, el operador limpia el contexto (`/clear` en Claude Code o Codex CLI).

## Corrida automática

- Una corrida larga (scripts/run-cards.sh, ver docs/agent/README.md) implementa, revisa con docs/agent/CHECKLIST-REVISION.md, corrige, abre el PR y espera CI. El push y la apertura del PR los hace el script, no la sesión del agente.
- Lo que solo Óscar puede hacer va como línea en .agent-logs/TAREAS-OSCAR.md (ignorado por git). Nunca escribas secretos.
