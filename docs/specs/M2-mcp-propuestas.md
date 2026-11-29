# M2 — MCP para Grok Bot y Claude: proponer tareas (opcional, al final)

- Módulo: MCP/API
- Agente / modelo: Claude Code / sonnet (corrida larga)
- Depende de: F1 (toca la misma pantalla de Aprobaciones). Tarjeta **opcional**: va la última y solo si Óscar la incluye en `CARDS`.
- Migración: nueva. Créala con `npx supabase migration new mcp_propuestas` y **no la renombres**: el CLI le pone la hora UTC actual. Comprueba que su prefijo es mayor que el de la última migración de la base (`ls supabase/migrations | tail -1`); si no lo es, renómbrala a ese prefijo más un minuto. Nunca uses fechas futuras (desde S1, revisión C4).
- Te necesita: fusionar, `npx supabase db push --remote --dry-run` y luego `npx supabase db push --remote` (sin `--include-all`) y, para conectar, crear un token en Ajustes → Conexiones.

## Objetivo

El servidor MCP ya existe (M1b, `app/api/mcp/route.ts`, solo lectura: `get_today`, `list_follow_ups`, `get_context`) y se conecta con un token personal en `Authorization: Bearer`. Esta tarjeta deja que un agente (Grok Bot, Claude Code u otro cliente MCP) **proponga** tareas sin escribir directamente: la propuesta cae en Aprobaciones y solo se crea la tarea cuando una persona la aprueba (regla de AGENTS.md: los agentes proponen con `change_proposal`). Y documenta cómo conectar Grok Bot y Claude.

## Alcance

- Desde S1 toda función nueva nace **sin** `execute`: da `grant execute … to authenticated` explícito a cada función que llame la app o una política RLS (también a los helpers de `private` usados en políticas), y nunca a `anon`. El job `db` corre `supabase test db` (`supabase/tests/privilegios.sql`) y falla si una función de `public` queda ejecutable por `anon` o si una `security definer` no fija `search_path = ''`.

Migración nueva (`set search_path = ''` en todo):

- `public.create_personal_token`: añade un parámetro opcional `p_can_propose boolean default false`; si es `true`, el `agent_grant` lleva `scopes = '{read,propose}'`. Si cambiar la firma rompe a los llamadores, crea `create_personal_token_v2` y usa esa en la UI; no edites la migración de M1a.
- `alter table public.change_proposal add column applied_at timestamptz` y `applied_ref uuid` (id del objeto creado).
- `public.mcp_propose_task(p_token text, p_company uuid, p_title text, p_due_on date, p_notes text) returns uuid` (`security definer`): valida el token como las RPC `mcp_*` de M1a, exige scope `propose`, membresía activa, `public.can_access(ws, 'client', p_company)` para el miembro del token, título 1–200, notas ≤ 2000. Inserta `change_proposal` con `proposal_type 'task.create'`, `resource_type 'client'`, `resource_id = p_company`, `payload = {"after": {"title", "due_on", "notes", "company_id"}}`, `proposed_by` = membresía del token y `proposed_via_agent_grant` = el grant. Audita `change_proposal.create` con `actor_type 'agent'`. Como las `mcp_*` de M1a, `grant execute … to anon, authenticated` (el token es la credencial) y **añádela** a la lista de `supabase/tests/privilegios.sql` (caso 1) en esta misma tarjeta; comprueba membresía `active` y rol vigente en cada llamada, no solo el token.
- `public.mcp_list_companies(p_token text) returns jsonb`: id y nombre de las empresas que el miembro ve (máx. 200), para que el agente elija `p_company`. Scope `read`.
- `public.apply_change_proposal(p_proposal uuid) returns uuid` (`security invoker`): solo para `proposal_type = 'task.create'`, `status = 'approved'` y `applied_at is null`; crea la `task` con la sesión de quien aprobó (RLS de `task` decide) y marca `applied_at`/`applied_ref` (esa actualización puntual con una función `security definer` mínima que solo toca esas dos columnas). Si ya estaba aplicada, devuelve `applied_ref`.
- `lib/supabase/types.ts` con lo nuevo.

Código:

- `lib/mcp/server.ts`: herramientas nuevas `list_companies({})` y `propose_task({ company_id, title, due_on?, notes? })`, con descripciones en español que dejen claro que **no crean la tarea**: «Crea una propuesta que el dueño debe aprobar en Aprobaciones». Mismo patrón `call(rpc, …)` y errores genéricos.
- `app/aprobaciones/actions.ts`: tras aprobar con éxito una propuesta `task.create`, llama a `apply_change_proposal` y muestra «Propuesta aprobada. Tarea creada.»; si falla la aplicación, «Aprobada, pero no se pudo crear la tarea» (la propuesta queda aprobada y sin `applied_at`; un botón «Crear tarea» en la bandeja de aprobadas recientes reintenta).
- `app/espacio/ajustes/conexiones/page.tsx`: casilla «Permitir que proponga tareas (las apruebas tú)» al crear el token.
- `docs/mcp.md`: sección «Conectar Grok Bot» (URL `https://<tu-dominio>/api/mcp` y encabezado HTTP `Authorization: Bearer <token>` en la pantalla de conectores MCP) y «Conectar Claude Code» (el `claude mcp add --transport http … --header "Authorization: Bearer <token>"` que ya está), qué puede leer y proponer el agente, y cómo revocar. No pongas tokens reales.

## Archivos propios

`supabase/migrations/<timestamp>_mcp_propuestas.sql`, `lib/supabase/types.ts`, `lib/mcp/**`, `app/api/mcp/route.ts` (solo si hace falta), `app/aprobaciones/actions.ts`, `app/aprobaciones/page.tsx` (solo el botón de reintento), `app/espacio/ajustes/conexiones/**`, `docs/mcp.md`, `tests/m2-*.test.ts`.

No toques: `app/globals.css`, `app/layout.tsx`, `components/ui/**`, `components/shell/**`, `app/espacio/nav.tsx`, `lib/nav.ts`, migraciones existentes, `package.json` (el SDK MCP ya está).

## Fuera de alcance

OAuth para clientes MCP, otros tipos de propuesta (contactos, contenido, conversaciones), que el agente apruebe, aprobar desde el chat del agente, límites de uso.

## Criterios de aceptación (criterio de terminado)

Con un token «puede proponer», `tools/list` muestra 5 herramientas; `propose_task` deja una propuesta pendiente en Aprobaciones; al aprobarla, la tarea aparece en Tareas y Hoy; al rechazarla, no se crea nada. Un token de solo lectura recibe error en `propose_task`. Un token revocado devuelve 401. Lint, typecheck, test y build en verde; jobs `check` y `db` en verde.

## Pruebas obligatorias

- `tests/m2-mcp-unit.test.ts` con `rpc` simulado: `tools/list` con 5 herramientas; `propose_task` valida entrada (título vacío, fecha mal formada) y llama a `mcp_propose_task` con los parámetros correctos; errores de la RPC se traducen sin filtrar detalles.
- `tests/m2-propuestas.test.ts` al estilo de `tests/m1a-tokens.test.ts` (`describe.skipIf` sin `SUPABASE_TEST_*`):
  1. Token con `propose` crea la propuesta con `proposed_via_agent_grant`; token solo `read` falla.
  2. Contractor solo propone sobre su cliente asignado.
  3. Aprobar + `apply_change_proposal` crea una sola tarea aunque se llame dos veces.
  4. Rechazada o pendiente: `apply_change_proposal` falla y no crea tarea.
  5. Token revocado no lista ni propone.
