-- M3 — La identidad del cliente viaja en el JWT, también a la API de datos.
alter table public.agent_grant
  add column oauth_client_id text,
  add constraint agent_grant_real_id check (id <> '00000000-0000-0000-0000-000000000000'::uuid);
create unique index agent_grant_oauth_active_idx
  on public.agent_grant (workspace_id, on_behalf_of, oauth_client_id)
  where oauth_client_id is not null and revoked_at is null;

-- Solo el flujo de concesión puede vincular un cliente OAuth a una membresía.
create policy agent_grant_insert_without_oauth on public.agent_grant
  as restrictive for insert to authenticated with check (oauth_client_id is null);

create or replace function private.current_agent_grant_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when auth.jwt() ? 'client_id' then coalesce((
      select g.id from public.agent_grant g
      join public.membership m on (m.workspace_id, m.id) = (g.workspace_id, g.on_behalf_of)
      where jsonb_typeof(auth.jwt() -> 'client_id') = 'string'
        and g.oauth_client_id = nullif(auth.jwt() ->> 'client_id', '')
        and m.user_id = auth.uid() and m.status = 'active'
        and g.revoked_at is null and (g.expires_at is null or g.expires_at > now())
      order by g.created_at desc, g.id desc limit 1
    ), '00000000-0000-0000-0000-000000000000'::uuid)
    when coalesce(auth.jwt() ->> 'agent_grant_id', '') = '' then null
    when (auth.jwt() ->> 'agent_grant_id')
      ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then (auth.jwt() ->> 'agent_grant_id')::uuid
    else '00000000-0000-0000-0000-000000000000'::uuid
  end;
$$;

create or replace function private.agent_allows(ws uuid, scope text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when scope = 'approve' and auth.jwt() ? 'client_id' then false
    when private.current_agent_grant_id() is null then true
    else exists (
      select 1
        from public.agent_grant g
        join public.membership m
          on m.id = g.on_behalf_of
         and m.workspace_id = g.workspace_id
       where g.id = private.current_agent_grant_id()
         and g.workspace_id = ws
         and g.revoked_at is null
         and (g.expires_at is null or g.expires_at > now())
         and m.user_id = auth.uid()
         and m.status = 'active'
         and (scope is null or scope = any (g.scopes))
    )
  end;
$$;

create function private.mcp_scopes(p_can_propose boolean, p_create_task boolean, p_create_draft boolean, p_capture_idea boolean)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array_remove(array['read', case when p_can_propose then 'propose' end,
    case when p_create_task then 'task.create_direct' end,
    case when p_create_draft then 'content.draft' end,
    case when p_capture_idea then 'content.idea' end], null::text);
$$;

create function public.oauth_grant_create(
  p_workspace uuid, p_client_id text, p_client_name text, p_can_propose boolean,
  p_create_task boolean default false, p_create_draft boolean default false, p_capture_idea boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_member uuid;
  v_grant uuid;
  v_scopes text[] := private.mcp_scopes(p_can_propose, p_create_task, p_create_draft, p_capture_idea);
  v_name text := trim(p_client_name);
begin
  if v_user is null or private.is_agent() then
    raise exception 'Solo una persona puede autorizar conexiones' using errcode = '42501';
  end if;
  if p_client_id is null or char_length(p_client_id) not between 1 and 200 or trim(p_client_id) <> p_client_id
     or v_name is null or char_length(v_name) not between 1 and 120 then
    raise exception 'Cliente OAuth no válido' using errcode = '22023';
  end if;

  select m.id into v_member from public.membership m
   where m.workspace_id = p_workspace and m.user_id = v_user and m.status = 'active';
  if not found then
    raise exception 'Espacio no disponible' using errcode = '42501';
  end if;

  -- Un cliente tiene un solo espacio por persona. Revocar no reactiva otro espacio.
  perform pg_advisory_xact_lock(hashtextextended(v_user::text || ':' || p_client_id, 0));
  update public.agent_grant g set revoked_at = now()
    from public.membership m
   where g.oauth_client_id = p_client_id and g.revoked_at is null
     and (m.workspace_id, m.id) = (g.workspace_id, g.on_behalf_of) and m.user_id = v_user;
  insert into public.agent_grant (workspace_id, on_behalf_of, oauth_client_id, name, scopes, created_by, expires_at)
  values (p_workspace, v_member, p_client_id, v_name, v_scopes, v_user, now() + interval '90 days')
  returning id into v_grant;
  insert into public.audit_event (
    workspace_id, actor_type, actor_user_id, membership_id, agent_grant_id, action, target_table, target_id, metadata
  ) values (
    p_workspace, 'person', v_user, v_member, v_grant, 'agent_grant.create', 'agent_grant', v_grant,
    jsonb_build_object('oauth_client_id', p_client_id, 'scopes', v_scopes)
  );
  return v_grant;
end;
$$;

create function private.mcp_grant(p_grant uuid, p_scope text)
returns table (workspace_id uuid, membership_id uuid, role public.member_role, agent_grant_id uuid, user_id uuid, scopes text[])
language plpgsql
stable
set search_path = ''
as $$
begin
  return query select g.workspace_id, m.id, m.role, g.id, m.user_id, g.scopes
    from public.agent_grant g
    join public.membership m on (m.workspace_id, m.id) = (g.workspace_id, g.on_behalf_of)
   where g.id = p_grant and g.revoked_at is null and (g.expires_at is null or g.expires_at > now())
     and m.status = 'active' and 'read' = any(g.scopes);
  if not found then
    raise exception 'Token no válido' using errcode = '28000';
  end if;
  if p_scope <> 'read' and not exists (
    select 1 from public.agent_grant g join public.membership m on (m.workspace_id, m.id) = (g.workspace_id, g.on_behalf_of)
     where g.id = p_grant and p_scope = any(g.scopes) and m.role in ('owner', 'employee', 'contractor')
  ) then
    raise exception 'Operación no permitida' using errcode = '42501';
  end if;
end;
$$;

create function private.mcp_session_grant()
returns uuid
language plpgsql
stable
set search_path = ''
as $$
begin
  if not private.is_agent() or not coalesce(auth.jwt() ? 'client_id', false) then
    raise exception 'Token no válido' using errcode = '28000';
  end if;
  return private.current_agent_grant_id();
end;
$$;

-- El Bearer personal de las acciones directas llega por un cliente sin sesión.
create function private.mcp_direct_token(p_token text)
returns uuid
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is not null then
    raise exception 'Token no válido' using errcode = '28000';
  end if;
  return (select agent_grant_id from private.resolve_token(p_token));
end;
$$;

create function public.create_personal_token_v3(p_workspace uuid, p_name text, p_days int default 90, p_can_propose boolean default false,
  p_create_task boolean default false, p_create_draft boolean default false, p_capture_idea boolean default false
)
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
          private.mcp_scopes(p_can_propose, p_create_task, p_create_draft, p_capture_idea), v_uid, v_expires)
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

create or replace function public.create_personal_token_v2(p_workspace uuid, p_name text, p_days int default 90, p_can_propose boolean default false)
returns text
language sql
set search_path = ''
as $$
  select public.create_personal_token_v3(p_workspace, p_name, p_days, p_can_propose);
$$;

create function private.mcp_get_today(p_grant uuid, p_date date default null)
returns jsonb
language plpgsql
volatile
set search_path = ''
as $$
declare
  r record;
  v_date date;
  v_tasks jsonb;
begin
  select * into r from private.mcp_grant(p_grant, 'read');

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

create or replace function public.mcp_get_today(p_token text, p_date date default null)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select private.mcp_get_today((select agent_grant_id from private.resolve_token(p_token)), p_date);
$$;

create function public.mcp_session_get_today(p_date date default null)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select private.mcp_get_today(private.mcp_session_grant(), p_date);
$$;

create function private.mcp_list_follow_ups(p_grant uuid, p_due_before date default null)
returns jsonb
language plpgsql
volatile
set search_path = ''
as $$
declare
  r record;
  v_until date;
  v_items jsonb;
begin
  select * into r from private.mcp_grant(p_grant, 'read');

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

create or replace function public.mcp_list_follow_ups(p_token text, p_due_before date default null)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select private.mcp_list_follow_ups((select agent_grant_id from private.resolve_token(p_token)), p_due_before);
$$;

create function public.mcp_session_list_follow_ups(p_due_before date default null)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select private.mcp_list_follow_ups(private.mcp_session_grant(), p_due_before);
$$;

create function private.mcp_get_context(p_grant uuid)
returns jsonb
language plpgsql
volatile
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
  select * into r from private.mcp_grant(p_grant, 'read');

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
    'can_propose', r.role in ('owner', 'employee', 'contractor') and 'propose' = any(r.scopes),
    'direct_scopes', case when r.role in ('owner', 'employee', 'contractor') then
      array(select s from unnest(r.scopes) s where s in ('task.create_direct', 'content.draft', 'content.idea'))
      else array[]::text[] end
  );
end;
$$;

create or replace function public.mcp_get_context(p_token text)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select private.mcp_get_context((select agent_grant_id from private.resolve_token(p_token)));
$$;

create function public.mcp_session_get_context()
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select private.mcp_get_context(private.mcp_session_grant());
$$;

create function private.mcp_list_companies(p_grant uuid)
returns jsonb
language plpgsql
volatile
set search_path = ''
as $$
declare
  r record;
  v_companies jsonb;
begin
  select * into r from private.mcp_grant(p_grant, 'read');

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

create or replace function public.mcp_list_companies(p_token text)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select private.mcp_list_companies((select agent_grant_id from private.resolve_token(p_token)));
$$;

create function public.mcp_session_list_companies()
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select private.mcp_list_companies(private.mcp_session_grant());
$$;

create function private.mcp_propose_task(p_grant uuid, p_company uuid, p_title text, p_due_on date, p_notes text)
returns uuid
language plpgsql
volatile
set search_path = ''
as $$
declare
  r record;
  v_title text := regexp_replace(p_title, '^\s+|\s+$', '', 'g');
  v_proposal uuid;
begin
  select * into r from private.mcp_grant(p_grant, 'propose');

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

create or replace function public.mcp_propose_task(p_token text, p_company uuid, p_title text, p_due_on date, p_notes text)
returns uuid
language sql
security definer
set search_path = ''
as $$
  select private.mcp_propose_task((select agent_grant_id from private.resolve_token(p_token)), p_company, p_title, p_due_on, p_notes);
$$;

create function public.mcp_session_propose_task(p_company uuid, p_title text, p_due_on date, p_notes text)
returns uuid
language sql
security definer
set search_path = ''
as $$
  select private.mcp_propose_task(private.mcp_session_grant(), p_company, p_title, p_due_on, p_notes);
$$;

create or replace function private.crm_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ws uuid;
  v_id uuid;
  v_user uuid := auth.uid();
  v_member uuid;
  v_agent uuid := private.current_agent_grant_id();
begin
  if tg_op = 'DELETE' then
    v_ws := old.workspace_id;
    v_id := old.id;
  else
    v_ws := new.workspace_id;
    v_id := new.id;
  end if;

  perform 1 from public.workspace w where w.id = v_ws;
  if not found then
    return null;
  end if;

  v_member := private.my_membership_id(v_ws);
  -- Para un Bearer personal, el helper de inserción registra el contexto solo
  -- durante su INSERT. La sesión OAuth conserva la auditoría normal del JWT.
  if v_user is null and tg_op = 'INSERT' and tg_table_name in ('task', 'content_piece')
     and split_part(current_setting('mcp.direct_write', true), ':', 1) = v_id::text then
    select g.id, m.user_id, m.id into v_agent, v_user, v_member
      from public.agent_grant g
      join public.membership m on (m.workspace_id, m.id) = (g.workspace_id, g.on_behalf_of)
     where g.id::text = split_part(current_setting('mcp.direct_write', true), ':', 2)
       and g.workspace_id = v_ws and m.user_id = new.created_by;
    if not found then
      raise exception 'No se pudo auditar la acción' using errcode = '42501';
    end if;
  end if;

  insert into public.audit_event (
    workspace_id, actor_type, actor_user_id, membership_id, agent_grant_id,
    action, target_table, target_id
  ) values (
    v_ws,
    case when v_agent is null then 'person'::public.actor_type else 'agent'::public.actor_type end,
    v_user,
    v_member,
    v_agent,
    'crm.' || tg_table_name || '.' || lower(tg_op),
    tg_table_name,
    v_id
  );

  return null;
end;
$$;

create function private.mcp_create_task(p_grant uuid, p_company uuid, p_title text, p_due_on date, p_notes text)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  r record;
  v_title text := regexp_replace(p_title, '^\s+|\s+$', '', 'g');
  v_id uuid := gen_random_uuid();
  v_previous_actor text := current_setting('mcp.direct_write', true);
begin
  select * into r from private.mcp_grant(p_grant, 'task.create_direct');
  if not exists (select 1 from public.company c where (c.workspace_id, c.id) = (r.workspace_id, p_company)
      and private.token_can_read(r.workspace_id, r.membership_id, r.role, c.id)) then
    raise exception 'Cliente no disponible' using errcode = '42501';
  end if;
  if v_title is null or char_length(v_title) not between 1 and 200 or char_length(p_notes) > 2000 then
    raise exception 'Datos de tarea inválidos' using errcode = '22023';
  end if;

  perform set_config('mcp.direct_write', v_id::text || ':' || r.agent_grant_id::text, true);
  insert into public.task (id, workspace_id, company_id, title, due_on, notes, created_by)
  values (v_id, r.workspace_id, p_company, v_title, p_due_on, p_notes, r.user_id);
  perform set_config('mcp.direct_write', coalesce(v_previous_actor, ''), true);
  return v_id;
end;
$$;

create function private.mcp_create_content(
  p_grant uuid, p_status public.content_status, p_title text, p_body text, p_channel text,
  p_company uuid, p_brand_profile uuid, p_planned_for timestamptz, p_timezone text
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  r record;
  v_id uuid := gen_random_uuid();
  v_title text := regexp_replace(p_title, '^\s+|\s+$', '', 'g');
  v_body text := regexp_replace(replace(coalesce(p_body, ''), E'\r\n', E'\n'), '\s+$', '', 'g');
  v_previous_actor text := current_setting('mcp.direct_write', true);
  v_timezone text;
  v_channel_limit integer := case p_channel when 'linkedin' then 3000 when 'instagram' then 2200
    when 'youtube' then 5000 when 'tiktok' then 2200 else 20000 end;
begin
  if p_status is null or p_status not in ('idea', 'borrador') then
    raise exception 'Estado no permitido' using errcode = '42501';
  end if;
  select * into r from private.mcp_grant(p_grant, case when p_status = 'idea' then 'content.idea' else 'content.draft' end);

  if not private.token_can_read(r.workspace_id, r.membership_id, r.role, p_company)
     or (p_company is not null and not exists (
       select 1 from public.company c where (c.workspace_id, c.id) = (r.workspace_id, p_company)
     )) or (p_brand_profile is not null and not exists (
       select 1 from public.brand_profile b where (b.workspace_id, b.id) = (r.workspace_id, p_brand_profile)
     )) then
    raise exception 'Recurso no disponible' using errcode = '42501';
  end if;

  if v_title is null or char_length(v_title) not between 1 and 160 or char_length(v_body) > v_channel_limit
     or p_channel is null or p_channel not in ('linkedin', 'instagram', 'facebook', 'youtube', 'tiktok', 'newsletter', 'otro')
     or (p_planned_for is not null and not isfinite(p_planned_for)) then
    raise exception 'Datos de contenido inválidos' using errcode = '22023';
  end if;
  select z.name into v_timezone from pg_catalog.pg_timezone_names z
   where z.name = coalesce(nullif(trim(p_timezone), ''), (select p.timezone from public.profile p where p.user_id = r.user_id));

  perform set_config('mcp.direct_write', v_id::text || ':' || r.agent_grant_id::text, true);
  insert into public.content_piece (id, workspace_id, title, body, channel, status, company_id, brand_profile_id,
    planned_for, timezone, created_by)
  values (v_id, r.workspace_id, v_title, v_body, p_channel, p_status, p_company, p_brand_profile,
    p_planned_for, coalesce(v_timezone, 'America/Guayaquil'), r.user_id);
  perform set_config('mcp.direct_write', coalesce(v_previous_actor, ''), true);
  return v_id;
end;
$$;

create function public.mcp_create_task(p_token text, p_company uuid, p_title text, p_due_on date default null, p_notes text default null)
returns uuid
language sql
security definer
set search_path = ''
as $$
  select private.mcp_create_task(private.mcp_direct_token(p_token), p_company, p_title, p_due_on, p_notes);
$$;

create function public.mcp_session_create_task(p_company uuid, p_title text, p_due_on date default null, p_notes text default null)
returns uuid
language sql
security definer
set search_path = ''
as $$
  select private.mcp_create_task(private.mcp_session_grant(), p_company, p_title, p_due_on, p_notes);
$$;

create function public.mcp_create_content_draft(p_token text, p_title text, p_channel text, p_body text default null, p_company uuid default null,
  p_brand_profile uuid default null, p_planned_for timestamptz default null, p_timezone text default null)
returns uuid
language sql
security definer
set search_path = ''
as $$
  select private.mcp_create_content(private.mcp_direct_token(p_token), 'borrador', p_title, p_body, p_channel, p_company, p_brand_profile, p_planned_for, p_timezone);
$$;

create function public.mcp_session_create_content_draft(p_title text, p_channel text, p_body text default null, p_company uuid default null,
  p_brand_profile uuid default null, p_planned_for timestamptz default null, p_timezone text default null)
returns uuid
language sql
security definer
set search_path = ''
as $$
  select private.mcp_create_content(private.mcp_session_grant(), 'borrador', p_title, p_body, p_channel, p_company, p_brand_profile, p_planned_for, p_timezone);
$$;

create function public.mcp_capture_idea(p_token text, p_title text, p_channel text, p_body text default null, p_company uuid default null,
  p_brand_profile uuid default null, p_planned_for timestamptz default null, p_timezone text default null)
returns uuid
language sql
security definer
set search_path = ''
as $$
  select private.mcp_create_content(private.mcp_direct_token(p_token), 'idea', p_title, p_body, p_channel, p_company, p_brand_profile, p_planned_for, p_timezone);
$$;

create function public.mcp_session_capture_idea(p_title text, p_channel text, p_body text default null, p_company uuid default null,
  p_brand_profile uuid default null, p_planned_for timestamptz default null, p_timezone text default null)
returns uuid
language sql
security definer
set search_path = ''
as $$
  select private.mcp_create_content(private.mcp_session_grant(), 'idea', p_title, p_body, p_channel, p_company, p_brand_profile, p_planned_for, p_timezone);
$$;

-- La API pública expone las variantes según el tipo de credencial.
revoke all on function public.oauth_grant_create(uuid, text, text, boolean, boolean, boolean, boolean) from public, anon, authenticated;
grant execute on function public.oauth_grant_create(uuid, text, text, boolean, boolean, boolean, boolean) to authenticated;
revoke all on function public.create_personal_token_v3(uuid, text, int, boolean, boolean, boolean, boolean) from public, anon, authenticated;
grant execute on function public.create_personal_token_v3(uuid, text, int, boolean, boolean, boolean, boolean) to authenticated;
revoke all on function public.mcp_session_get_today(date) from public, anon, authenticated;
grant execute on function public.mcp_session_get_today(date) to authenticated;
revoke all on function public.mcp_session_list_follow_ups(date) from public, anon, authenticated;
grant execute on function public.mcp_session_list_follow_ups(date) to authenticated;
revoke all on function public.mcp_session_get_context() from public, anon, authenticated;
grant execute on function public.mcp_session_get_context() to authenticated;
revoke all on function public.mcp_session_list_companies() from public, anon, authenticated;
grant execute on function public.mcp_session_list_companies() to authenticated;
revoke all on function public.mcp_session_propose_task(uuid, text, date, text) from public, anon, authenticated;
grant execute on function public.mcp_session_propose_task(uuid, text, date, text) to authenticated;
revoke all on function public.mcp_session_create_task(uuid, text, date, text) from public, anon, authenticated;
grant execute on function public.mcp_session_create_task(uuid, text, date, text) to authenticated;
revoke all on function public.mcp_create_task(text, uuid, text, date, text) from public, anon, authenticated;
grant execute on function public.mcp_create_task(text, uuid, text, date, text) to anon, authenticated;
revoke all on function public.mcp_session_create_content_draft(text, text, text, uuid, uuid, timestamptz, text) from public, anon, authenticated;
grant execute on function public.mcp_session_create_content_draft(text, text, text, uuid, uuid, timestamptz, text) to authenticated;
revoke all on function public.mcp_create_content_draft(text, text, text, text, uuid, uuid, timestamptz, text) from public, anon, authenticated;
grant execute on function public.mcp_create_content_draft(text, text, text, text, uuid, uuid, timestamptz, text) to anon, authenticated;
revoke all on function public.mcp_session_capture_idea(text, text, text, uuid, uuid, timestamptz, text) from public, anon, authenticated;
grant execute on function public.mcp_session_capture_idea(text, text, text, uuid, uuid, timestamptz, text) to authenticated;
revoke all on function public.mcp_capture_idea(text, text, text, text, uuid, uuid, timestamptz, text) from public, anon, authenticated;
grant execute on function public.mcp_capture_idea(text, text, text, text, uuid, uuid, timestamptz, text) to anon, authenticated;
revoke all on function private.mcp_scopes(boolean, boolean, boolean, boolean) from public, anon, authenticated, service_role;
revoke all on function private.mcp_grant(uuid, text) from public, anon, authenticated, service_role;
revoke all on function private.mcp_session_grant() from public, anon, authenticated, service_role;
revoke all on function private.mcp_direct_token(text) from public, anon, authenticated, service_role;
revoke all on function private.mcp_get_today(uuid, date) from public, anon, authenticated, service_role;
revoke all on function private.mcp_list_follow_ups(uuid, date) from public, anon, authenticated, service_role;
revoke all on function private.mcp_get_context(uuid) from public, anon, authenticated, service_role;
revoke all on function private.mcp_list_companies(uuid) from public, anon, authenticated, service_role;
revoke all on function private.mcp_propose_task(uuid, uuid, text, date, text) from public, anon, authenticated, service_role;
revoke all on function private.mcp_create_task(uuid, uuid, text, date, text) from public, anon, authenticated, service_role;
revoke all on function private.mcp_create_content(uuid, public.content_status, text, text, text, uuid, uuid, timestamptz, text) from public, anon, authenticated, service_role;
