# C1 — CRM: esquema, RLS y pruebas

- Módulo: CRM y tareas
- Agente / modelo: Claude Code / sonnet (corrida larga)
- Depende de: U1
- Te necesita: solo fusionar y `npx supabase db push --remote`

## Objetivo

Tablas de empresas, contactos, oportunidades y conversaciones con aislamiento por workspace y por cliente asignado, según G4.

## Alcance

Una migración nueva con:

- `company`: `id`, `workspace_id`, `name` (obligatorio), `website`, `notes`, `created_by` (default `auth.uid()`), `created_at`, `updated_at`, `unique (workspace_id, id)`.
- `contact`: `id`, `workspace_id`, `company_id` (opcional, FK compuesta a `company (workspace_id, id)`, `on delete set null (company_id)`), `full_name` (obligatorio), `email` (en minúsculas si existe), `phone`, `source` (fuente de llegada), `notes`, `created_by`, fechas, `unique (workspace_id, id)`.
- `opportunity`: `id`, `workspace_id`, `contact_id` y `company_id` (FK compuestas; al menos uno obligatorio), `title`, `stage` enum `opportunity_stage` (`contacto`, `conversacion`, `propuesta`, `ganada`, `perdida`, default `contacto`), `amount numeric(12,2)` opcional con `currency char(3)` en mayúsculas (obligatoria si hay importe), `lost_reason` (obligatoria si `perdida`), `paused_until date` y `pause_reason`, `closed_at` (lo pone un trigger al pasar a ganada o perdida), fechas. Si llega `contact_id` sin `company_id`, un trigger copia la empresa del contacto.
- `interaction` (conversación registrada): `id`, `workspace_id`, `contact_id` (obligatorio), `opportunity_id` (opcional), `occurred_at timestamptz default now()`, `channel`, `summary` (obligatorio), `outcome`, `evidence_type` (`observed`, `self_reported`, `measured`; default `observed`), `created_by`.
- Las FK compuestas impiden mezclar filas de dos workspaces.
- Alcance por cliente: el «cliente» de G4 es `company` (`access_grant.resource_type = 'client'`, `resource_id = company.id`). Helpers en `private` (`security definer`, `search_path = ''`):
  - `crm_can_read(ws, company_id)`: si `company_id` es null, solo owner y employee; si no, `public.can_access(ws, 'client', company_id)`.
  - `crm_can_write(ws, company_id)`: igual, pero nunca viewer ni agente.
  - Una conversación toma el alcance de su contacto.
- Políticas:
  - SELECT: `crm_can_read` y `private.agent_allows(workspace_id, 'read')`.
  - INSERT y UPDATE: `crm_can_write` (USING y WITH CHECK).
  - DELETE: owner o employee, nunca agente.
  - `company` INSERT: solo owner o employee. El contractor edita la empresa asignada pero no crea empresas.
  - Los agentes no escriben: propondrán cambios con `change_proposal` en otra tarjeta.
- Auditoría: un trigger `security definer` escribe `audit_event` (`crm.<tabla>.<insert|update|delete>`) con persona, miembro y hora. Si el workspace ya no existe (borrado en cascada), el trigger no escribe, para no bloquear el borrado del espacio.
- GRANT explícitos a `authenticated` y `service_role`, y el mismo `revoke truncate, references, trigger, maintain` que N1. `anon` nada.
- Índices por `workspace_id`, `company_id`, `contact_id` y `stage`.
- `supabase/seed.sql`:
  - Empresas `…0201` (asignada al contractor con `access_grant` `client`) y `…0202` (no asignada).
  - Contactos `…0211` (de 0201), `…0212` (de 0202) y `…0213` (sin empresa).
  - Oportunidades `…0221` (0201) y `…0222` (0202), y una conversación `…0231` del contacto 0211.
  - Los ids tienen la forma `00000000-0000-0000-0000-000000000201`.

## Fuera de alcance

UI (C2), tareas (C3b), cobros y ofertas versionadas, importación (I1), búsqueda difusa.

## Criterios de aceptación (criterio de terminado)

El owner y el employee ven y editan todo el CRM de su espacio. El contractor solo ve y edita lo de la empresa 0201; 0202 y el contacto sin empresa no existen para él. El viewer solo lee su alcance. Un agente solo lee, y solo con scope `read`. Nada cruza workspaces.

## Pruebas obligatorias

`tests/c1-crm-rls.test.ts`, estilo N4. Casos:

1. Owner y employee: CRUD completo.
2. Contractor: ve 0201, 0211 y 0221, pero no 0202, 0212, 0213 ni 0222. No puede crear una empresa y sí un contacto en 0201.
3. Viewer: recibe error al insertar o actualizar.
4. Un agente sin scope `read` no ve nada.
5. Un usuario de otro workspace no ve nada.
6. La FK compuesta impide enlazar un contacto con una empresa de otro workspace.
7. `perdida` sin `lost_reason` falla.
8. Cada escritura deja `audit_event`.
9. El owner puede borrar un workspace de prueba con datos de CRM (créalo dentro de la prueba).
