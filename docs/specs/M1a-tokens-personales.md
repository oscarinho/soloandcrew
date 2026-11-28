# M1a — Tokens personales para agentes (base de datos)

- Módulo: MCP/API
- Agente / modelo: Claude Code / sonnet (corrida larga)
- Depende de: C4
- Te necesita: solo fusionar y `npx supabase db push --remote`

## Objetivo

Un miembro crea un token personal de solo lectura para conectar un agente (Claude, Codex, etc.). El token es un `agent_grant` con scope `read`: revocar la concesión o la membresía lo apaga. OAuth por usuario queda fuera.

## Alcance

Migración nueva:

- `private.agent_token`: `agent_grant_id uuid primary key references public.agent_grant on delete cascade`, `token_hash bytea not null unique` (sha256), `created_at`, `last_used_at`. Está en el esquema `private`: sin GRANT a `anon` ni `authenticated`.
- `public.create_personal_token(p_workspace uuid, p_name text, p_days int default 90) returns text` (`security definer`, `search_path = ''`):
  - Exige usuario autenticado, miembro activo y que no sea agente. `p_days` va de 1 a 365.
  - Crea el `agent_grant` (`on_behalf_of` = su membresía, `scopes = '{read}'`, `expires_at`).
  - Genera `'sc_' || encode(extensions.gen_random_bytes(32), 'hex')` y guarda solo `extensions.digest(token, 'sha256')`.
  - Escribe `audit_event` `agent_token.create` y devuelve el token una sola vez.
  - EXECUTE solo a `authenticated`.
- `private.resolve_token(p_token text)`: devuelve el workspace, la membresía, el rol, el `agent_grant_id` y el `user_id` si el token es válido: concesión no revocada ni vencida, con scope `read` y membresía activa. Actualiza `last_used_at` y si no, no devuelve filas.
- Tres RPC de lectura (`security definer`, `search_path = ''`, `returns jsonb`; EXECUTE a `anon` y `authenticated`, con la justificación en un comentario: el token es la credencial):
  - `public.mcp_get_today(p_token text, p_date date default null)`: tareas no hechas vencidas y de hoy en la zona del perfil.
  - `public.mcp_list_follow_ups(p_token text, p_due_before date default null)`: tareas abiertas enlazadas a contacto u oportunidad con `due_on <= p_due_before` (por defecto hoy + 7), con nombre del contacto, título y etapa de la oportunidad.
  - `public.mcp_get_context(p_token text)`: nombre del espacio, nombre visible, rol, zona horaria y número de oportunidades abiertas por etapa.
  - Si el token no es válido, lanzan una excepción con `errcode '28000'`.
  - Visibilidad igual a G4 para el miembro del token: owner y employee ven el espacio entero; contractor y viewer solo filas de empresas en su `access_grant` `client` y tareas asignadas a ellos. Nunca aceptan ids de workspace del llamador.

## Fuera de alcance

Servidor MCP y UI (M1b), escritura y propuestas por token, OAuth, límites de uso.

## Criterios de aceptación (criterio de terminado)

Con un token válido, las tres RPC devuelven solo lo que el miembro podría ver con su sesión. Un token revocado, vencido o de un miembro revocado falla. Nadie puede leer `token_hash` desde la API.

## Pruebas obligatorias

`tests/m1a-tokens.test.ts`:

1. El owner crea un token y `mcp_get_context` funciona con la anon key.
2. Un token inventado da error.
3. Tras `revoked_at` en el `agent_grant`, falla.
4. Tras revocar la membresía (trigger existente), falla.
5. Vencido, falla.
6. El token del contractor no devuelve tareas de la empresa 0202; el conjunto de ids devuelto está contenido en el que ve el contractor por RLS.
7. `select` sobre `private.agent_token` con `authenticated` falla.
8. Un agente (JWT con `agent_grant_id`) no puede crear tokens.
