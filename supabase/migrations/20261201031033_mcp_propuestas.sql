-- M2 — Los tokens personales pueden proponer; una persona aplica la decisión.
alter table public.change_proposal
  add column applied_at timestamptz,
  add column applied_ref uuid;

create policy change_proposal_insert_unapplied on public.change_proposal
  as restrictive for insert to authenticated
  with check (applied_at is null and applied_ref is null);

-- La firma original sigue disponible para los clientes existentes.
create function public.create_personal_token_v2(p_workspace uuid, p_name text, p_days int default 90, p_can_propose boolean default false)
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
  values (p_workspace, v_membership, v_name,
          case when p_can_propose then array['read', 'propose'] else array['read'] end, v_uid, v_expires)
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

revoke all on function public.create_personal_token_v2(uuid, text, int, boolean) from public, anon, service_role;
grant execute on function public.create_personal_token_v2(uuid, text, int, boolean) to authenticated;

create or replace function public.create_personal_token(p_workspace uuid, p_name text, p_days int default 90)
returns text
language sql
volatile
security invoker
set search_path = ''
as $$
  select public.create_personal_token_v2(p_workspace, p_name, p_days, false);
$$;

-- Junto con el contexto existente, anuncia si las herramientas de propuestas
-- están disponibles. Los tokens de solo lectura conservan su catálogo MCP.
create or replace function public.mcp_get_context(p_token text)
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
  v_voice jsonb;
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

  -- Todos los roles ven las versiones aprobadas. null si aún no hay ninguna.
  select jsonb_build_object(
           'version', b.version,
           'voice', b.voice,
           'voice_examples', to_jsonb(b.voice_examples),
           'avoid', to_jsonb(b.avoid)
         )
    into v_voice
    from public.brand_kit_version b
   where b.workspace_id = r.workspace_id
     and b.status = 'aprobada'
   order by b.version desc
   limit 1;

  return jsonb_build_object(
    'workspace_name', v_ws_name,
    'display_name', v_display,
    'role', r.role,
    'timezone', coalesce(v_tz, 'America/Guayaquil'),
    'open_opportunities_by_stage', v_stages,
    'brand_voice', v_voice,
    'can_propose', r.role in ('owner', 'employee', 'contractor') and exists (
      select 1 from public.agent_grant g
       where g.id = r.agent_grant_id and 'propose' = any(g.scopes)
    )
  );
end;
$$;

create function public.mcp_list_companies(p_token text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  r record;
  v_companies jsonb;
begin
  select * into r from private.resolve_token(p_token);
  if not found then
    raise exception 'Token no válido' using errcode = '28000';
  end if;

  select coalesce(jsonb_agg(to_jsonb(c) order by c.name, c.id), '[]'::jsonb)
    into v_companies
    from (
      select c.id, c.name
        from public.company c
       where c.workspace_id = r.workspace_id
         and private.token_can_read(r.workspace_id, r.membership_id, r.role, c.id)
       order by c.name, c.id
       limit 200
    ) c;
  return v_companies;
end;
$$;

create function public.mcp_propose_task(p_token text, p_company uuid, p_title text, p_due_on date, p_notes text)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  r record;
  v_title text := regexp_replace(p_title, '^\s+|\s+$', '', 'g');
  v_proposal uuid;
begin
  select * into r from private.resolve_token(p_token);
  if not found then
    raise exception 'Token no válido' using errcode = '28000';
  end if;

  if r.role not in ('owner', 'employee', 'contractor') or not exists (
    select 1 from public.agent_grant g where g.id = r.agent_grant_id and 'propose' = any(g.scopes)
  ) then
    raise exception 'Sin permiso para proponer tareas' using errcode = '42501';
  end if;

  -- El token personal llega sin una sesión JWT. Reutiliza la regla de acceso
  -- por cliente de M1a con la membresía y el rol que acaba de resolver el token.
  if not exists (
    select 1 from public.company c
     where c.workspace_id = r.workspace_id and c.id = p_company
       and private.token_can_read(r.workspace_id, r.membership_id, r.role, c.id)
  ) then
    raise exception 'Cliente no disponible' using errcode = '42501';
  end if;

  if v_title is null or char_length(v_title) not between 1 and 200 or char_length(p_notes) > 2000 then
    raise exception 'Datos de tarea inválidos' using errcode = '22023';
  end if;

  insert into public.change_proposal (
    workspace_id, proposal_type, resource_type, resource_id, payload, proposed_by, proposed_via_agent_grant
  ) values (
    r.workspace_id, 'task.create', 'client', p_company,
    jsonb_build_object('after', jsonb_build_object(
      'title', v_title, 'due_on', p_due_on, 'notes', p_notes, 'company_id', p_company
    )), r.membership_id, r.agent_grant_id
  ) returning id into v_proposal;

  insert into public.audit_event (
    workspace_id, actor_type, actor_user_id, membership_id, agent_grant_id,
    action, target_table, target_id, metadata
  ) values (
    r.workspace_id, 'agent', r.user_id, r.membership_id, r.agent_grant_id,
    'change_proposal.create', 'change_proposal', v_proposal, jsonb_build_object('proposal_type', 'task.create')
  );
  return v_proposal;
end;
$$;

revoke all on function public.mcp_list_companies(text) from public;
revoke all on function public.mcp_propose_task(text, uuid, text, date, text) from public;
grant execute on function public.mcp_list_companies(text) to anon, authenticated;
grant execute on function public.mcp_propose_task(text, uuid, text, date, text) to anon, authenticated;

-- El único permiso elevado de la aplicación: registrar la tarea que la sesión
-- de la persona que aprobó ya pudo insertar. El esquema private no se expone.
create function private.mark_task_proposal_applied(p_proposal uuid, p_task uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.change_proposal p
     set applied_at = now(), applied_ref = t.id
    from public.task t
   where p.id = p_proposal
     and p.proposal_type = 'task.create' and p.status = 'approved' and p.applied_at is null
     and p.resource_type = 'client'
     and not private.is_agent()
     and p.decided_by = private.my_membership_id(p.workspace_id)
     and public.has_role(p.workspace_id, '{owner,employee}')
     and public.can_access(p.workspace_id, p.resource_type, p.resource_id)
     and t.id = p_task and t.workspace_id = p.workspace_id and t.created_by = auth.uid()
     and t.company_id = p.resource_id and t.title = p.payload #>> '{after,title}'
     and t.due_on is not distinct from (p.payload #>> '{after,due_on}')::date
     and t.notes is not distinct from p.payload #>> '{after,notes}'
     and exists (
       select 1 from public.audit_event a
        where a.workspace_id = p.workspace_id and a.target_table = 'change_proposal' and a.target_id = p.id
          and a.action = 'change_proposal.approve' and a.actor_type = 'person' and a.membership_id = p.decided_by
     );
  if not found then
    raise exception 'No se pudo registrar la aplicación' using errcode = '42501';
  end if;
end;
$$;

create function public.apply_change_proposal(p_proposal uuid)
returns uuid
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  p public.change_proposal%rowtype;
  v_after jsonb;
  v_task uuid;
begin
  if auth.uid() is null or private.is_agent() then
    raise exception 'Solo una persona con sesión puede aplicar propuestas' using errcode = '42501';
  end if;

  -- Serializa los reintentos antes de leer, sin conceder UPDATE a la sesión.
  perform pg_advisory_xact_lock(hashtextextended('change_proposal.apply:' || p_proposal::text, 0));
  select * into p from public.change_proposal where id = p_proposal;
  if not found or p.proposal_type <> 'task.create' or p.resource_type <> 'client' or p.status <> 'approved' then
    raise exception 'Propuesta de tarea aprobada no disponible' using errcode = '55000';
  end if;
  if p.decided_by is distinct from private.my_membership_id(p.workspace_id)
     or not public.has_role(p.workspace_id, '{owner,employee}') then
    raise exception 'Solo quien aprobó puede aplicar la propuesta' using errcode = '42501';
  end if;
  if p.applied_at is not null then
    return p.applied_ref;
  end if;

  v_after := p.payload -> 'after';
  if (v_after ->> 'company_id')::uuid is distinct from p.resource_id
     or nullif(trim(v_after ->> 'title'), '') is null
     or char_length(v_after ->> 'title') > 200 or char_length(v_after ->> 'notes') > 2000 then
    raise exception 'Datos de tarea inválidos' using errcode = '22023';
  end if;

  insert into public.task (workspace_id, company_id, title, due_on, notes)
  values (p.workspace_id, p.resource_id, v_after ->> 'title', (v_after ->> 'due_on')::date, v_after ->> 'notes')
  returning id into v_task;
  perform private.mark_task_proposal_applied(p.id, v_task);
  return v_task;
end;
$$;

revoke all on function private.mark_task_proposal_applied(uuid, uuid) from public, anon;
revoke all on function public.apply_change_proposal(uuid) from public, anon;
grant execute on function private.mark_task_proposal_applied(uuid, uuid) to authenticated;
grant execute on function public.apply_change_proposal(uuid) to authenticated;
