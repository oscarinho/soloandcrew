# M3 — MCP con OAuth para Claude web y Claude Desktop

- Módulo: MCP/API y Núcleo (identidad de agente)
- Decidido por Óscar (30 nov 2026): **entra justo después de M2, antes del piloto**. Usa Claude web y Desktop a diario.
- Agente / modelo: Claude Code / sonnet (corrida larga). Revisión con el modelo más fuerte disponible: toca la identidad de agente de N1b.
- Depende de: M2 (propuestas por MCP y `agent_grant` con scope `propose`). Claude Code sigue funcionando con el token personal (`--header`).
- Migración: nueva. Créala con `npx supabase migration new mcp_oauth` y **no la renombres**: el CLI le pone la hora UTC actual. Comprueba que su prefijo es mayor que el de la última migración de la base (`ls supabase/migrations | tail -1`); si no lo es, renómbrala a ese prefijo más un minuto. Nunca uses fechas futuras (desde S1, revisión C4).
- Te necesita, **antes de lanzar la tarjeta**:
  1. Nada en la nube antes de lanzar. La tarjeta se construye y se prueba con el stack local.
  2. Tras fusionar, en Supabase → Authentication → OAuth Server: activar el servidor OAuth 2.1, con la ruta de autorización `/oauth/consent` y el registro dinámico de clientes activado (Claude se registra solo; la pantalla de consentimiento solo acepta los dominios de la lista fija).
  3. Tras fusionar: `npx supabase db push --remote --dry-run` y luego `npx supabase db push --remote` (sin `--include-all`).
  4. En Claude, Ajustes → Conectores → «Añadir conector personalizado» con `https://soloandcrew.vercel.app/api/mcp`.

## Objetivo

Los conectores personalizados de Claude (web, Desktop y móvil) se autentican con OAuth 2.0 (DCR o CIMD). La cabecera fija con token está en beta y solo para algunas organizaciones (https://claude.com/docs/connectors/building/authentication). Supabase Auth puede actuar como servidor OAuth 2.1 para MCP, con descubrimiento y registro dinámico (https://supabase.com/docs/guides/auth/oauth-server/mcp-authentication). Esta tarjeta hace que el MCP acepte esos tokens **sin dar al agente más poder que el token personal de hoy**: solo leer y proponer.

## Seguridad (lo bloqueante de esta tarjeta)

Un access token del servidor OAuth de Supabase es un JWT de usuario, firmado por el proyecto. Con él se puede llamar **directamente** a `/rest/v1` con la RLS de la persona. Hoy `private.current_agent_grant_id()` solo mira el claim `agent_grant_id`, así que ese JWT contaría como **persona** y podría escribir en tablas de negocio. Por eso:

- Toda sesión cuyo JWT traiga el claim del cliente OAuth (confirma el nombre exacto, `client_id`, en https://supabase.com/docs/guides/auth/oauth-server/token-security) se trata como **agente**, venga por `/api/mcp` o directa por la Data API.
- Ese agente se resuelve a un `agent_grant` del mismo usuario creado en el consentimiento. Si no hay concesión vigente, se usa el uuid nulo (no ve nada), como hace hoy un claim mal formado.
- Sin esa parte, la tarjeta **no está terminada**, aunque el conector funcione.

## Alcance

- Desde S1 toda función nueva nace **sin** `execute`: da `grant execute … to authenticated` explícito a cada función que llame la app o una política RLS (también a los helpers de `private` usados en políticas), y nunca a `anon`. El job `db` corre `supabase test db` (`supabase/tests/privilegios.sql`) y falla si una función de `public` queda ejecutable por `anon` o si una `security definer` no fija `search_path = ''`.

Migración nueva:

- `alter table public.agent_grant add column oauth_client_id text`, con un índice único parcial `(workspace_id, on_behalf_of, oauth_client_id) where oauth_client_id is not null and revoked_at is null`. Los nombres son los de `agent_grant` en N1: `on_behalf_of` (membresía), `scopes`, `expires_at` y `revoked_at`.
- `create or replace function private.current_agent_grant_id()` (misma firma, mismo `search_path`, mismos GRANT):
  1. Si hay `agent_grant_id`, se comporta como ahora.
  2. Si no, y hay claim de cliente OAuth, devuelve el `agent_grant` vigente (`revoked_at is null` y `expires_at` nulo o futuro) con ese `oauth_client_id`, cuya membresía `on_behalf_of` es activa y de `auth.uid()`. Si hay varios espacios, el claim no lo dice: usa el más reciente y documenta que la conexión OAuth es de un solo espacio, o el uuid nulo si no existe.
  3. Si no hay ninguno de los dos, `null` (persona).

  **No edites** la migración de N1b: esto va en la nueva.
- `public.oauth_grant_create(p_workspace uuid, p_client_id text, p_client_name text, p_can_propose boolean) returns uuid` (`security definer`): la llama la pantalla de consentimiento con la sesión normal de la persona.
  - Exige membresía activa, `not private.is_agent()`, `p_client_id` de 1 a 200 y nombre de 1 a 120.
  - Crea o reactiva el `agent_grant` con `scopes` `{read}` o `{read,propose}`, vence en 90 días y audita `agent_grant.create`, con `oauth_client_id`.
  - `grant execute … to authenticated`.
- Las RPC de MCP para sesión OAuth: el servidor MCP llama con el JWT del usuario. Las `mcp_*` de M1a y M2 reciben `p_token`; añade variantes sin token (`mcp_session_get_today`, `mcp_session_list_follow_ups`, `mcp_session_get_context`, `mcp_session_list_companies` y `mcp_session_propose_task`) que exijan `private.is_agent()` y el scope que corresponda, y que compartan la lógica con las de token a través de helpers `private` que reciban el `agent_grant`. Mismo resultado y mismos errores.
- `lib/supabase/types.ts` con lo nuevo.

Código:

- `app/.well-known/oauth-protected-resource/route.ts`: metadatos de recurso protegido (RFC 9728), con `resource` = la URL del MCP y `authorization_servers` = `https://<ref>.supabase.co/auth/v1`, tomado de `NEXT_PUBLIC_SUPABASE_URL`. Sin variables nuevas.
- `app/api/mcp/route.ts` y `lib/mcp/server.ts`:
  - Si el Bearer es un token personal (`sc_…`), todo sigue igual.
  - Si no, valida el JWT con Supabase Auth, exige el claim de cliente y llama a las `mcp_session_*` con un cliente de Supabase que lleva ese JWT.
  - Si falla, `401` con `WWW-Authenticate: Bearer resource_metadata="…/.well-known/oauth-protected-resource"`.
- `app/oauth/consent/page.tsx`: lee los datos de la autorización con las funciones del SDK de Supabase Auth que indica https://supabase.com/docs/guides/auth/oauth-server/getting-started. Si la versión instalada de `@supabase/supabase-js` no las trae, **para** y anótalo; no subas versiones sin decirlo.
  - Muestra el nombre del cliente, el dominio de redirección y los permisos.
  - Pide elegir espacio y la casilla «Permitir que proponga tareas (las apruebas tú)».
  - Rechaza sin preguntar si el dominio de redirección no está en una lista fija: `claude.ai`, `claude.com` y `localhost`.
  - «Permitir» llama a `oauth_grant_create` y aprueba. «Denegar» deniega.
- `app/espacio/ajustes/conexiones`: lista también las conexiones OAuth (cliente, espacio, permisos y vencimiento) con «Revocar», que revoca el `agent_grant`. El token sigue siendo válido hasta que caduca, pero ya no ve nada.
- `docs/mcp.md`: sección «Conectar Claude (web o Desktop)», con pasos, qué ve, qué propone y cómo revocar.

## Archivos propios

`supabase/migrations/<timestamp>_mcp_oauth.sql`, `lib/supabase/types.ts`, `lib/mcp/**`, `app/api/mcp/route.ts`, `app/.well-known/oauth-protected-resource/**`, `app/oauth/consent/**`, `app/espacio/ajustes/conexiones/**`, `docs/mcp.md`, `supabase/tests/privilegios.sql` (solo añadir las funciones nuevas a la lista), `supabase/config.jsonc` (solo `auth.oauth_server.enabled: true` y `allow_dynamic_registration: true`, para el stack local y CI; la ruta `/oauth/consent` ya está), `tests/m3-*.test.ts`.

No toques: migraciones existentes, `components/ui/**`, `components/shell/**`, `app/espacio/nav.tsx`, `lib/nav.ts`, `next.config.ts`, el flujo de login de N2.

## Fuera de alcance

Escribir sin aprobación, otros tipos de propuesta, publicar el conector en el directorio de Claude, CIMD propio, clientes que no sean Claude (funcionarán si cumplen OAuth, pero no se prueban), límites de uso.

## Criterios de aceptación (criterio de terminado)

- Desde Claude web se añade el conector, aparece la pantalla de consentimiento de Solo & Crew y, tras permitir, «¿qué tengo hoy?» responde con las tareas.
- `propose_task` crea una propuesta pendiente solo si se marcó la casilla.
- Con el mismo access token, un `POST /rest/v1/task` directo **falla** por RLS, y un `GET /rest/v1/task` solo devuelve lo que permite la concesión.
- Revocar en Conexiones corta el acceso en la siguiente llamada.
- El token personal (`sc_…`) sigue funcionando igual.
- Lint, typecheck, test y build en verde, y jobs `check` y `db` en verde.

## Pruebas obligatorias

- `tests/m3-mcp-oauth-unit.test.ts`:
  - El enrutado del Bearer: `sc_…` va a las RPC de token y un JWT a las de sesión.
  - Cabecera `WWW-Authenticate` con `resource_metadata`.
  - Metadatos RFC 9728 bien formados.
  - Lista de dominios de redirección (`claude.ai.evil.com` rechazado).
- `tests/m3-agente-oauth.test.ts` (JWT firmados como en `tests/rls-roles.test.ts`, `describe.skipIf` sin `SUPABASE_TEST_*`):
  1. Un JWT con el claim de cliente y sin `agent_grant` no ve ninguna tabla de negocio.
  2. Con una concesión `{read}`: SELECT sí; INSERT, UPDATE y DELETE en `task`, `contact` y `content_piece` fallan.
  3. Con `{read,propose}`: inserta `change_proposal` y no puede aprobarla.
  4. Una concesión revocada o vencida no ve nada.
  5. La concesión de otro usuario con el mismo `client_id` no sirve.
  6. Un JWT de persona sin claims de agente se comporta igual que antes: los casos de N4 siguen verdes.
  7. `anon` no ejecuta `oauth_grant_create` ni las `mcp_session_*`.
