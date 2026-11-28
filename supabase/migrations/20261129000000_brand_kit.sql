-- B1a — Brand kit: esquema, Storage y RLS.
-- Kit de marca del espacio con versiones. Solo se usa la última versión aprobada.
--   - Un solo borrador por workspace; una versión aprobada no se modifica ni se borra
--     (salvo la cascada al borrar su workspace, como audit_event).
--   - Owner y employee leen todo y editan el borrador. Contractor y viewer solo ven
--     versiones aprobadas. Agentes: solo lectura con scope 'read'.
--   - Aprobar solo con public.approve_brand_kit: owner, o employee con
--     approval_delegation vigente de tipo 'brand'. Nunca un agente.
--   - Bucket privado brand-assets: rutas <workspace_id>/logos/<uuid>.<ext>.

-- ---------------------------------------------------------------------------
-- Helpers puros
-- ---------------------------------------------------------------------------

-- Texto a uuid; null si no es un uuid (nunca lanza error).
create function private.try_uuid(p text)
returns uuid
language sql
immutable
set search_path = ''
as $$
  select case
    when p ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then p::uuid
  end;
$$;

-- colors: lista de {name, hex} con name no vacío y hex #RRGGBB.
create function private.valid_brand_colors(p jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when p is null or jsonb_typeof(p) <> 'array' then false
    else not exists (
       select 1
         from jsonb_array_elements(p) as e(item)
        where jsonb_typeof(e.item) <> 'object'
           or jsonb_typeof(e.item -> 'name') is distinct from 'string'
           or length(trim(e.item ->> 'name')) = 0
           or jsonb_typeof(e.item -> 'hex') is distinct from 'string'
           or (e.item ->> 'hex') !~ '^#[0-9A-Fa-f]{6}$'
    )
  end;
$$;

-- fonts: objeto {heading, body}; cada clave, si está, es texto.
create function private.valid_brand_fonts(p jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p is not null
     and jsonb_typeof(p) = 'object'
     and (not (p ? 'heading') or jsonb_typeof(p -> 'heading') = 'string')
     and (not (p ? 'body') or jsonb_typeof(p -> 'body') = 'string');
$$;

revoke all on function private.try_uuid(text) from public, anon;
revoke all on function private.valid_brand_colors(jsonb) from public, anon;
revoke all on function private.valid_brand_fonts(jsonb) from public, anon;
grant execute on function private.try_uuid(text) to authenticated, service_role;
grant execute on function private.valid_brand_colors(jsonb) to authenticated, service_role;
grant execute on function private.valid_brand_fonts(jsonb) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Tabla
-- ---------------------------------------------------------------------------

create table public.brand_kit_version (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspace (id) on delete cascade,
  -- 0 (o vacía) = la asigna el trigger (máximo + 1).
  version int not null default 0 check (version > 0),
  status text not null default 'borrador' check (status in ('borrador', 'aprobada')),
  colors jsonb not null default '[]'::jsonb check (private.valid_brand_colors(colors)),
  fonts jsonb not null default '{}'::jsonb check (private.valid_brand_fonts(fonts)),
  voice text,
  voice_examples text[] not null default '{}',
  avoid text[] not null default '{}',
  -- Rutas dentro del bucket brand-assets.
  logo_paths text[] not null default '{}',
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  approved_by uuid references auth.users (id) on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  unique (workspace_id, version),
  check ((status = 'aprobada') = (approved_at is not null))
);

-- Un solo borrador por workspace.
create unique index brand_kit_version_one_draft
  on public.brand_kit_version (workspace_id)
  where status = 'borrador';

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------

create trigger brand_kit_version_set_updated_at
  before update on public.brand_kit_version
  for each row execute function public.set_updated_at();

-- Versión, created_by y aprobación. Desde el Data API (current_user authenticated
-- o anon) no se puede crear ni pasar una versión a aprobada: solo approve_brand_kit
-- (security definer, corre como su dueño) o service role. Una versión aprobada no
-- se modifica (tampoco con service role).
-- security invoker a propósito: current_user debe ser el rol de quien escribe.
create function private.brand_kit_before_write()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_client boolean := current_user in ('authenticated', 'anon');
begin
  if tg_op = 'INSERT' then
    if new.version is null or new.version = 0 then
      select coalesce(max(v.version), 0) + 1
        into new.version
        from public.brand_kit_version v
       where v.workspace_id = new.workspace_id;
    end if;
    if v_client then
      if new.status <> 'borrador' then
        raise exception 'Una versión nueva empieza como borrador' using errcode = '42501';
      end if;
      new.created_by := auth.uid();
      new.approved_by := null;
      new.approved_at := null;
    end if;
    return new;
  end if;

  if old.status = 'aprobada' then
    raise exception 'Una versión aprobada no se modifica' using errcode = '55000';
  end if;

  new.created_by := old.created_by;
  if v_client then
    if new.status <> 'borrador' then
      raise exception 'Para aprobar usa approve_brand_kit' using errcode = '42501';
    end if;
    new.workspace_id := old.workspace_id;
    new.version := old.version;
    new.approved_by := null;
    new.approved_at := null;
  end if;
  return new;
end;
$$;

revoke all on function private.brand_kit_before_write() from public, anon;
grant execute on function private.brand_kit_before_write() to authenticated, service_role;

create trigger brand_kit_version_before_write
  before insert or update on public.brand_kit_version
  for each row execute function private.brand_kit_before_write();

-- Sin DELETE de versiones aprobadas, salvo la cascada al borrar su workspace.
create function private.brand_kit_before_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status = 'aprobada'
     and exists (select 1 from public.workspace w where w.id = old.workspace_id) then
    raise exception 'Una versión aprobada no se borra' using errcode = '55000';
  end if;
  return old;
end;
$$;

revoke all on function private.brand_kit_before_delete() from public, anon, authenticated;

create trigger brand_kit_version_before_delete
  before delete on public.brand_kit_version
  for each row execute function private.brand_kit_before_delete();

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table public.brand_kit_version enable row level security;

-- Owner y employee: todo. Contractor y viewer: solo aprobadas. Agente: scope 'read'.
create policy brand_kit_version_select on public.brand_kit_version
  for select to authenticated
  using (
    (
      public.has_role(workspace_id, '{owner,employee}')
      or (status = 'aprobada' and public.is_member(workspace_id))
    )
    and private.agent_allows(workspace_id, 'read')
  );

create policy brand_kit_version_insert on public.brand_kit_version
  for insert to authenticated
  with check (
    public.has_role(workspace_id, '{owner,employee}')
    and not private.is_agent()
    and status = 'borrador'
  );

-- USING incluye las aprobadas a propósito: así editarlas falla con error del
-- trigger en lugar de afectar 0 filas en silencio.
create policy brand_kit_version_update on public.brand_kit_version
  for update to authenticated
  using (public.has_role(workspace_id, '{owner,employee}') and not private.is_agent())
  with check (public.has_role(workspace_id, '{owner,employee}') and not private.is_agent());

create policy brand_kit_version_delete on public.brand_kit_version
  for delete to authenticated
  using (
    status = 'borrador'
    and public.has_role(workspace_id, '{owner,employee}')
    and not private.is_agent()
  );

-- ---------------------------------------------------------------------------
-- GRANT del Data API (mismo patrón que 20261128150000_grants_data_api.sql). anon nada.
-- ---------------------------------------------------------------------------

revoke all on public.brand_kit_version from anon;
grant select, insert, update, delete on public.brand_kit_version to authenticated, service_role;
revoke truncate, references, trigger, maintain on public.brand_kit_version from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Aprobar una versión
-- ---------------------------------------------------------------------------

create function public.approve_brand_kit(p_version uuid)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_ws uuid;
  v_status text;
  v_number int;
  v_member uuid;
  v_role public.member_role;
begin
  if v_uid is null then
    raise exception 'No autenticado' using errcode = '42501';
  end if;
  -- Publicar la marca exige una persona: un agente nunca aprueba.
  if private.is_agent() then
    raise exception 'Un agente no aprueba el brand kit' using errcode = '42501';
  end if;

  select v.workspace_id, v.status, v.version
    into v_ws, v_status, v_number
    from public.brand_kit_version v
   where v.id = p_version
     for update;

  if not found then
    raise exception 'Versión no encontrada' using errcode = 'P0002';
  end if;

  select m.id, m.role
    into v_member, v_role
    from public.membership m
   where m.workspace_id = v_ws
     and m.user_id = v_uid
     and m.status = 'active';

  -- Mismo mensaje que "no existe" para no filtrar versiones de otros workspaces.
  if v_member is null then
    raise exception 'Versión no encontrada' using errcode = 'P0002';
  end if;

  if not (
    v_role = 'owner'
    or (
      v_role = 'employee'
      and exists (
        select 1
          from public.approval_delegation d
         where d.workspace_id = v_ws
           and d.delegate_membership_id = v_member
           and lower(d.proposal_type) = 'brand'
           and d.revoked_at is null
           and d.valid_from <= now()
           and (d.valid_until is null or now() < d.valid_until)
      )
    )
  ) then
    raise exception 'Sin permiso para aprobar el brand kit' using errcode = '42501';
  end if;

  if v_status <> 'borrador' then
    raise exception 'La versión ya está aprobada' using errcode = '55000';
  end if;

  update public.brand_kit_version
     set status = 'aprobada',
         approved_by = v_uid,
         approved_at = now()
   where id = p_version;

  insert into public.audit_event (
    workspace_id, actor_type, actor_user_id, membership_id, agent_grant_id,
    action, target_table, target_id, metadata
  ) values (
    v_ws, 'person', v_uid, v_member, null,
    'brand_kit.approve', 'brand_kit_version', p_version,
    jsonb_build_object('version', v_number)
  );

  return v_number;
end;
$$;

revoke all on function public.approve_brand_kit(uuid) from public, anon;
grant execute on function public.approve_brand_kit(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Storage: bucket privado brand-assets
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'brand-assets', 'brand-assets', false, 5242880,
  array['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']
)
on conflict (id) do nothing;

-- Workspace de una ruta de escritura válida (<uuid>/logos/<uuid>.<ext>); null si no.
create function private.brand_asset_workspace(p_name text)
returns uuid
language sql
immutable
set search_path = ''
as $$
  select case
    when p_name ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/logos/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpe?g|webp|svg)$'
      then private.try_uuid(split_part(p_name, '/', 1))
  end;
$$;

revoke all on function private.brand_asset_workspace(text) from public, anon;
grant execute on function private.brand_asset_workspace(text) to authenticated, service_role;

-- Leer: miembro activo del workspace de la primera carpeta; agente con scope 'read'.
create policy brand_assets_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'brand-assets'
    and public.is_member(private.try_uuid((storage.foldername(name))[1]))
    and private.agent_allows(private.try_uuid((storage.foldername(name))[1]), 'read')
  );

-- Subir, actualizar y borrar: owner o employee, nunca agente.
create policy brand_assets_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'brand-assets'
    and public.has_role(private.brand_asset_workspace(name), '{owner,employee}')
    and not private.is_agent()
  );

create policy brand_assets_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'brand-assets'
    and public.has_role(private.try_uuid((storage.foldername(name))[1]), '{owner,employee}')
    and not private.is_agent()
  )
  with check (
    bucket_id = 'brand-assets'
    and public.has_role(private.brand_asset_workspace(name), '{owner,employee}')
    and not private.is_agent()
  );

create policy brand_assets_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'brand-assets'
    and public.has_role(private.try_uuid((storage.foldername(name))[1]), '{owner,employee}')
    and not private.is_agent()
  );

-- ---------------------------------------------------------------------------
-- mcp_get_context (M1a): misma firma; añade la voz de la última versión aprobada.
-- ---------------------------------------------------------------------------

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
    'brand_voice', v_voice
  );
end;
$$;
