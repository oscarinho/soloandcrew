-- M1a — Tokens personales de solo lectura para agentes.
-- Un token es un agent_grant con scope 'read' del miembro que lo crea: revocar la
-- concesión o la membresía (trigger de N1) lo apaga. Solo se guarda el sha256.
-- Las RPC mcp_* aplican la visibilidad de G4 del miembro del token y nunca
-- aceptan ids de workspace del llamador.

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Tabla (esquema private: el Data API no la expone; sin GRANT a anon ni authenticated)
-- ---------------------------------------------------------------------------

create table private.agent_token (
  agent_grant_id uuid primary key references public.agent_grant (id) on delete cascade,
  token_hash bytea not null unique,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);

alter table private.agent_token enable row level security;

revoke all on private.agent_token from public, anon, authenticated;
grant select, insert, update, delete on private.agent_token to service_role;

-- ---------------------------------------------------------------------------
-- Crear token
-- ---------------------------------------------------------------------------

create function public.create_personal_token(p_workspace uuid, p_name text, p_days int default 90)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_name text := nullif(trim(coalesce(p_name, '')), '');
  v_membership uuid;
  v_grant uuid;
  v_expires timestamptz;
  v_token text;
begin
  if v_uid is null or private.is_agent() then
    raise exception 'Solo una persona con sesión puede crear tokens' using errcode = '42501';
  end if;

  select m.id into v_membership
    from public.membership m
   where m.workspace_id = p_workspace
     and m.user_id = v_uid
     and m.status = 'active';
  if v_membership is null then
    raise exception 'No eres miembro activo de este espacio' using errcode = '42501';
  end if;

  if v_name is null or char_length(v_name) > 80 then
    raise exception 'El nombre es obligatorio (máximo 80 caracteres)' using errcode = '22023';
  end if;
  if p_days is null or p_days < 1 or p_days > 365 then
    raise exception 'La vigencia va de 1 a 365 días' using errcode = '22023';
  end if;

  v_expires := now() + make_interval(days => p_days);

  insert into public.agent_grant (workspace_id, on_behalf_of, name, scopes, created_by, expires_at)
  values (p_workspace, v_membership, v_name, '{read}', v_uid, v_expires)
  returning id into v_grant;

  v_token := 'sc_' || encode(extensions.gen_random_bytes(32), 'hex');

  insert into private.agent_token (agent_grant_id, token_hash)
  values (v_grant, extensions.digest(v_token, 'sha256'));

  insert into public.audit_event (
    workspace_id, actor_type, actor_user_id, membership_id, agent_grant_id,
    action, target_table, target_id, metadata
  ) values (
    p_workspace, 'person', v_uid, v_membership, v_grant,
    'agent_token.create', 'agent_grant', v_grant,
    jsonb_build_object('name', v_name, 'expires_at', v_expires)
  );

  -- Se devuelve una sola vez; no se puede recuperar después.
  return v_token;
end;
$$;

revoke all on function public.create_personal_token(uuid, text, int) from public, anon, service_role;
grant execute on function public.create_personal_token(uuid, text, int) to authenticated;

-- ---------------------------------------------------------------------------
-- Resolver token (solo lo llaman las RPC mcp_*)
-- ---------------------------------------------------------------------------

create function private.resolve_token(p_token text)
returns table (
  workspace_id uuid,
  membership_id uuid,
  role public.member_role,
  agent_grant_id uuid,
  user_id uuid
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if p_token is null or p_token !~ '^sc_[0-9a-f]{64}$' then
    return;
  end if;

  return query
  update private.agent_token t
     set last_used_at = now()
    from public.agent_grant g
    join public.membership m
      on m.id = g.on_behalf_of
     and m.workspace_id = g.workspace_id
   where t.token_hash = extensions.digest(p_token, 'sha256')
     and g.id = t.agent_grant_id
     and g.revoked_at is null
     and (g.expires_at is null or g.expires_at > now())
     and 'read' = any (g.scopes)
     and m.status = 'active'
  returning g.workspace_id, m.id, m.role, g.id, m.user_id;
end;
$$;

revoke all on function private.resolve_token(text) from public, anon, authenticated;

-- Visibilidad G4 del miembro del token sobre una fila de CRM (igual que
-- private.crm_can_read): owner y employee todo; contractor y viewer solo empresas
-- de su access_grant 'client'. Sin empresa: solo owner y employee.
create function private.token_can_read(
  p_ws uuid,
  p_membership uuid,
  p_role public.member_role,
  p_company uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_role in ('owner', 'employee')
      or (
        p_company is not null
        and exists (
          select 1
            from public.access_grant g
           where g.workspace_id = p_ws
             and g.membership_id = p_membership
             and g.resource_type = 'client'
             and g.resource_id = p_company
        )
      );
$$;

revoke all on function private.token_can_read(uuid, uuid, public.member_role, uuid) from public, anon, authenticated;

-- Fecha local de hoy en la zona del perfil (America/Guayaquil si falta o no es válida).
create function private.token_today(p_user uuid)
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select (now() at time zone coalesce(
    (select z.name
       from public.profile p
       join pg_catalog.pg_timezone_names z on z.name = p.timezone
      where p.user_id = p_user),
    'America/Guayaquil'
  ))::date;
$$;

revoke all on function private.token_today(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- RPC de lectura por token.
-- EXECUTE a anon y authenticated a propósito: el token es la credencial (el
-- cliente MCP no tiene sesión de Supabase). Sin token válido lanzan 28000.
-- ---------------------------------------------------------------------------

create function public.mcp_get_today(p_token text, p_date date default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  r record;
  v_date date;
  v_tasks jsonb;
begin
  select * into r from private.resolve_token(p_token);
  if r.workspace_id is null then
    raise exception 'Token no válido' using errcode = '28000';
  end if;

  v_date := coalesce(p_date, private.token_today(r.user_id));

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', t.id,
           'title', t.title,
           'status', t.status,
           'due_on', t.due_on,
           'overdue', t.due_on < v_date,
           'contact_id', t.contact_id,
           'opportunity_id', t.opportunity_id
         ) order by t.due_on, t.title), '[]'::jsonb)
    into v_tasks
    from public.task t
   where t.workspace_id = r.workspace_id
     and t.status <> 'hecho'
     and t.due_on <= v_date
     and (private.token_can_read(r.workspace_id, r.membership_id, r.role, t.company_id)
          or t.assignee_membership_id = r.membership_id);

  return jsonb_build_object('date', v_date, 'tasks', v_tasks);
end;
$$;

create function public.mcp_list_follow_ups(p_token text, p_due_before date default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  r record;
  v_until date;
  v_items jsonb;
begin
  select * into r from private.resolve_token(p_token);
  if r.workspace_id is null then
    raise exception 'Token no válido' using errcode = '28000';
  end if;

  v_until := coalesce(p_due_before, private.token_today(r.user_id) + 7);

  -- Contacto y oportunidad solo si el miembro los ve; si no, quedan en null.
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', t.id,
           'title', t.title,
           'status', t.status,
           'due_on', t.due_on,
           'contact_id', c.id,
           'contact_name', c.full_name,
           'opportunity_id', o.id,
           'opportunity_title', o.title,
           'opportunity_stage', o.stage
         ) order by t.due_on, t.title), '[]'::jsonb)
    into v_items
    from public.task t
    left join public.contact c
      on c.workspace_id = t.workspace_id
     and c.id = t.contact_id
     and private.token_can_read(r.workspace_id, r.membership_id, r.role, c.company_id)
    left join public.opportunity o
      on o.workspace_id = t.workspace_id
     and o.id = t.opportunity_id
     and private.token_can_read(r.workspace_id, r.membership_id, r.role, o.company_id)
   where t.workspace_id = r.workspace_id
     and t.status <> 'hecho'
     and (t.contact_id is not null or t.opportunity_id is not null)
     and t.due_on <= v_until
     and (private.token_can_read(r.workspace_id, r.membership_id, r.role, t.company_id)
          or t.assignee_membership_id = r.membership_id);

  return jsonb_build_object('due_before', v_until, 'follow_ups', v_items);
end;
$$;

create function public.mcp_get_context(p_token text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  r record;
  v_ws_name text;
  v_display text;
  v_tz text;
  v_stages jsonb;
begin
  select * into r from private.resolve_token(p_token);
  if r.workspace_id is null then
    raise exception 'Token no válido' using errcode = '28000';
  end if;

  select w.name into v_ws_name from public.workspace w where w.id = r.workspace_id;
  select p.display_name, p.timezone into v_display, v_tz from public.profile p where p.user_id = r.user_id;

  select coalesce(jsonb_object_agg(s.stage, s.n), '{}'::jsonb)
    into v_stages
    from (
      select o.stage, count(*) as n
        from public.opportunity o
       where o.workspace_id = r.workspace_id
         and o.stage not in ('ganada', 'perdida')
         and private.token_can_read(r.workspace_id, r.membership_id, r.role, o.company_id)
       group by o.stage
    ) s;

  return jsonb_build_object(
    'workspace_name', v_ws_name,
    'display_name', v_display,
    'role', r.role,
    'timezone', coalesce(v_tz, 'America/Guayaquil'),
    'open_opportunities_by_stage', v_stages
  );
end;
$$;

revoke all on function public.mcp_get_today(text, date) from public;
revoke all on function public.mcp_list_follow_ups(text, date) from public;
revoke all on function public.mcp_get_context(text) from public;
grant execute on function public.mcp_get_today(text, date) to anon, authenticated, service_role;
grant execute on function public.mcp_list_follow_ups(text, date) to anon, authenticated, service_role;
grant execute on function public.mcp_get_context(text) to anon, authenticated, service_role;
