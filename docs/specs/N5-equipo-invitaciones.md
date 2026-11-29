# N5 — Equipo: invitar por enlace, aceptar, roles y accesos

- Módulo: Núcleo (multiusuario)
- Agente / modelo: Claude Code / sonnet (corrida larga)
- Depende de: F1 (necesita que `?next` se conserve tras el login). En la cola va después de F1.
- Migración: nueva. Créala con `npx supabase migration new equipo_invitaciones` y **no la renombres**: el CLI le pone la hora UTC actual. Comprueba que su prefijo es mayor que el de la última migración de la base (`ls supabase/migrations | tail -1`); si no lo es, renómbrala a ese prefijo más un minuto. Nunca uses fechas futuras (desde S1, revisión C4).
- Te necesita: fusionar y después, en `main` actualizado, `npx supabase db push --remote --dry-run` y, si solo lista las migraciones esperadas, `npx supabase db push --remote` (sin `--include-all`).

## Objetivo

Que el «Crew» exista de verdad: hoy la tabla `invitation` (núcleo N1) y sus políticas están, pero no hay forma de invitar ni de aceptar, y `ensureWorkspace` le crea un espacio propio a cualquiera que entre. El owner invita a una persona con un rol, le pasa el enlace por el canal que quiera (la app no envía correos), la persona entra con Google y queda en el espacio con ese rol. El owner cambia roles, revoca y asigna clientes o proyectos a freelancers y lectores.

## Alcance

Migración nueva (todo `security definer` con `set search_path = ''`, `not private.is_agent()`, GRANT EXECUTE solo a `authenticated`, `revoke all … from public, anon`):

- `public.create_invitation(p_workspace uuid, p_email text, p_role public.member_role) returns text`: solo owner activo; `p_role <> 'owner'`; normaliza el email a minúsculas y valida formato básico. Si ya hay una pendiente para ese email, la marca `revoked` y crea otra. Genera el token como en `20261128230000_tokens_personales.sql` (`'inv_' || encode(extensions.gen_random_bytes(32), 'hex')`), guarda solo `encode(extensions.digest(token, 'sha256'), 'hex')` en `invitation.token_hash` y devuelve el token en claro **una sola vez**. Audita `invitation.create` (sin el token).
- `public.accept_invitation(p_token text) returns uuid` (devuelve `workspace_id`): busca por hash; exige `status = 'pending'`, `expires_at > now()` y que `lower(auth.jwt() ->> 'email')` sea el email invitado. Crea la `membership` (`status 'active'`, rol de la invitación) o reactiva una `revoked` existente con ese rol; marca la invitación `accepted` con `accepted_at`. Errores con mensajes fijos y `errcode` propio: `invitation_invalid`, `invitation_expired`, `invitation_email_mismatch`. Audita `invitation.accept`.
- `public.revoke_invitation(p_invitation uuid) returns void`: owner; pasa a `revoked`. Audita.
- `public.set_member_role(p_membership uuid, p_role public.member_role) returns void` y `public.revoke_member(p_membership uuid) returns void`: owner; nunca dejan el workspace sin owner activo (no puedes degradarte ni revocarte si eres el único owner); `revoke_member` pone `status 'revoked'` (el trigger existente `revoke_agent_grants_on_membership_revoke` revoca sus tokens). Auditan `membership.role_change` y `membership.revoke`.
- Invitaciones vencidas: `accept_invitation` las marca `expired` al detectarlas; no hace falta cron. `create_invitation` fija `expires_at = now() + interval '7 days'` en el servidor (no lo acepta del cliente).
- **Solo por funciones (revisión A2):** hoy las políticas `invitation_insert` e `invitation_update` dejan al owner escribir la tabla directo (token_hash, rol, estado y vencimiento a mano). Quítalas: `drop policy invitation_insert`, `drop policy invitation_update` y `revoke insert, update, delete on public.invitation from authenticated`; deja `invitation_select` para el owner. Así el rol, el vencimiento, el hash y el uso único solo los fija el servidor.
- **Siempre un owner (revisión A2):** la política `membership_update` deja al owner cambiar su propia fila directo. Añade un trigger `before update or delete` en `public.membership` (`security definer`, `search_path = ''`) que impida dejar el workspace sin ningún owner `active` (cubre también updates directos, no solo `set_member_role`/`revoke_member`).
- `accept_invitation`: un solo uso (pasa a `accepted` en la misma transacción, con `for update` sobre la fila), compara `lower(auth.jwt() ->> 'email')` con el email invitado y exige `not private.is_agent()`; el rol sale de la fila de la invitación, nunca de un parámetro. Si quien acepta ya tiene membresía `active` en ese workspace, `invitation_invalid` (no sirve para cambiar de rol).
- Desde S1 toda función nueva nace **sin** `execute`: da `grant execute … to authenticated` explícito a cada función que llame la app o una política RLS (también a los helpers de `private` usados en políticas), y nunca a `anon`. El job `db` corre `supabase test db` (`supabase/tests/privilegios.sql`) y falla si una función de `public` queda ejecutable por `anon` o si una `security definer` no fija `search_path = ''`.
- `lib/supabase/types.ts` con las funciones nuevas (formato del generador; si no puedes regenerar, CI lo corrige).

Código:

- `lib/equipo/validation.ts` (puro): `parseInviteInput(email, role)`, `inviteLink(origin, token)` → `${origin}/invitacion/${token}`, `canChangeRole(actorRole, targetIsLastOwner, newRole)`.
- `app/espacio/ajustes/equipo/page.tsx` + `actions.ts` (solo owner; otros roles ven «Solo el dueño gestiona el equipo»):
  - Miembros activos y revocados: nombre (`profile.display_name` si RLS lo deja leer; si no, «Miembro»), rol, estado. Cambiar rol (select) y «Quitar acceso» con `Dialog` de confirmación.
  - Invitaciones pendientes: email, rol, vence. «Anular».
  - Formulario «Invitar»: email y rol (Empleado, Freelancer o proveedor, Lector). Al crear muestra el enlace **una vez** con botón «Copiar» y el aviso «Este enlace solo se muestra ahora. Envíalo tú por WhatsApp o correo.».
  - Accesos de freelancer/lector: por miembro, lista de clientes (`company`) asignados con «Asignar cliente» (select de empresas) y «Quitar»; insert/delete en `access_grant` con `resource_type 'client'` y `granted_by = auth.uid()` (las políticas de owner ya existen). Proyectos (`'project'`) igual, eligiendo entre tableros (`board`) y pizarras (`whiteboard`).
- `app/espacio/ajustes/page.tsx`: un enlace «Equipo» a `/espacio/ajustes/equipo`, como el de Conexiones. No cambies `lib/nav.ts` ni `app/espacio/nav.tsx`.
- `app/invitacion/[token]/page.tsx` + `actions.ts` (fuera de `/espacio`, dentro de `Suspense` como el resto): sin sesión, botón «Entrar con Google para aceptar» que va a `/login?next=/invitacion/<token>`. Con sesión, muestra el email de la sesión y «Aceptar invitación»; al aceptar llama a `accept_invitation` y redirige a `/espacio`. Errores en español: enlace inválido o usado, vencido, «Esta invitación es para otro correo; entra con esa cuenta».
- `app/auth/callback/route.ts`: si `next` empieza por `/invitacion/`, **no** llames a `ensureWorkspace` (la aceptación crea la membresía); en el resto, igual que ahora.
- El token nunca va a logs, `audit_event`, PR ni URL de terceros.

## Archivos propios

`supabase/migrations/<timestamp>_equipo_invitaciones.sql`, `lib/supabase/types.ts`, `lib/equipo/**`, `app/espacio/ajustes/equipo/**`, `app/espacio/ajustes/page.tsx` (solo el enlace), `app/invitacion/**`, `app/auth/callback/route.ts`, `tests/n5-*.test.ts`, `e2e/equipo.spec.ts` (opcional).

No toques: `app/globals.css`, `app/layout.tsx`, `components/ui/**`, `components/shell/**`, `app/espacio/nav.tsx`, `lib/nav.ts`, `supabase/seed.sql`, migraciones existentes, `package.json`.

## Fuera de alcance

Enviar correos, selector de varios espacios para quien ya tiene uno propio (anótalo en el PR como riesgo), delegación de aprobaciones desde la UI, transferir la propiedad, invitar owners.

## Criterios de aceptación (criterio de terminado)

El owner invita a `x@ejemplo.com` como Freelancer, copia el enlace; esa persona entra con Google por el enlace y aterriza en `/espacio` del workspace del owner, sin espacio propio creado, viendo solo los clientes asignados. El owner le cambia el rol a Lector y luego le quita el acceso: deja de ver el espacio. Un enlace usado, vencido o abierto con otro correo muestra su error. Lint, typecheck, test y build en verde; jobs `check` y `db` en verde.

## Pruebas obligatorias

- `tests/n5-equipo-unit.test.ts`: `parseInviteInput` (email válido, mayúsculas, sin @, rol owner rechazado), `inviteLink`, `canChangeRole`.
- `tests/n5-equipo.test.ts` al estilo de `tests/rls-roles.test.ts` (JWT firmados con `email` en el claim, `describe.skipIf` sin `SUPABASE_TEST_*`); filas propias con ids únicos y borrado al final:
  1. Owner crea invitación: devuelve token; en la tabla solo hay hash (≠ token).
  2. Employee, contractor, viewer y agente no pueden crear invitaciones.
  3. Aceptar con el email correcto crea membership activa con el rol; segunda vez → `invitation_invalid`.
  4. Email distinto → `invitation_email_mismatch`; vencida (pon `expires_at` en el pasado con service role) → `invitation_expired`.
  5. `set_member_role` y `revoke_member`: el único owner no puede degradarse ni revocarse.
  6. Revocar a un miembro revoca sus `agent_grant`.
  7. `audit_event` tiene `invitation.create`, `invitation.accept`, `membership.revoke` y ninguno contiene el token.
  8. El owner no puede insertar ni actualizar `invitation` directo por el Data API (solo por las funciones).
  9. Un update directo que deje el workspace sin owner activo falla (trigger).
  10. Dos `accept_invitation` simultáneos con el mismo token: solo uno crea membresía.
