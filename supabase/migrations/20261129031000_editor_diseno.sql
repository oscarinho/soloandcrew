-- E2: editor de diseño propio (Konva). Diseños y plantillas del usuario por espacio.
-- El diseño es el recurso compartible tipo 'project' (access_grant.resource_id = design.id).

create function private.design_document_valid(doc jsonb)
returns boolean language sql immutable strict set search_path = ''
as $$
  -- coalesce: si falta una clave, jsonb_typeof da null y un check con null pasaría.
  select coalesce(jsonb_typeof(doc) = 'object'
    and jsonb_typeof(doc -> 'version') = 'number'
    and jsonb_typeof(doc -> 'width') = 'number'
    and jsonb_typeof(doc -> 'height') = 'number'
    and jsonb_typeof(doc -> 'layers') = 'array', false);
$$;
revoke all on function private.design_document_valid(jsonb) from public, anon;
grant execute on function private.design_document_valid(jsonb) to authenticated, service_role;

create table public.design (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspace (id) on delete cascade,
  title text not null constraint design_title_check check (char_length(btrim(title)) between 1 and 160),
  preset text not null constraint design_preset_check check (preset in ('linkedin_post', 'story', 'carousel', 'custom')),
  width integer not null constraint design_width_check check (width > 0 and width <= 4096),
  height integer not null constraint design_height_check check (height > 0 and height <= 4096),
  document jsonb not null
    constraint design_document_shape_check check (private.design_document_valid(document))
    constraint design_document_size_check check (pg_column_size(document) <= 5242880),
  version integer not null default 1,
  archived_at timestamptz,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  updated_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id)
);

create index design_workspace_active_idx on public.design (workspace_id, archived_at, updated_at desc);

create trigger design_set_updated_at before update on public.design
  for each row execute function public.set_updated_at();

-- La versión solo la calcula la base: sube en 1 cuando cambia el documento.
create function private.design_before_update()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.workspace_id is distinct from old.workspace_id then
    raise exception 'No se puede mover un diseño a otro espacio' using errcode = '42501';
  end if;
  new.created_by := old.created_by;
  new.version := old.version;
  if new.document is distinct from old.document then
    new.version := old.version + 1;
    new.updated_by := coalesce(auth.uid(), new.updated_by);
  end if;
  return new;
end;
$$;
revoke all on function private.design_before_update() from public, anon, authenticated, service_role;
create trigger design_before_update before update on public.design
  for each row execute function private.design_before_update();

create table public.design_template (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspace (id) on delete cascade,
  name text not null constraint design_template_name_check check (char_length(btrim(name)) between 1 and 120),
  preset text not null constraint design_template_preset_check check (preset in ('linkedin_post', 'story', 'carousel', 'custom')),
  width integer not null constraint design_template_width_check check (width > 0 and width <= 4096),
  height integer not null constraint design_template_height_check check (height > 0 and height <= 4096),
  document jsonb not null
    constraint design_template_document_shape_check check (private.design_document_valid(document))
    constraint design_template_document_size_check check (pg_column_size(document) <= 5242880),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id)
);

create index design_template_workspace_idx on public.design_template (workspace_id, created_at desc);

create trigger design_template_set_updated_at before update on public.design_template
  for each row execute function public.set_updated_at();

create function private.design_template_before_update()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.workspace_id is distinct from old.workspace_id then
    raise exception 'No se puede mover una plantilla a otro espacio' using errcode = '42501';
  end if;
  new.created_by := old.created_by;
  return new;
end;
$$;
revoke all on function private.design_template_before_update() from public, anon, authenticated, service_role;
create trigger design_template_before_update before update on public.design_template
  for each row execute function private.design_template_before_update();

-- Auditoría: design.create, design.delete, design.template.create, design.template.delete.
create function private.design_audit()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_workspace uuid := case when tg_op = 'DELETE' then old.workspace_id else new.workspace_id end;
  v_target uuid := case when tg_op = 'DELETE' then old.id else new.id end;
  v_prefix text := case when tg_table_name = 'design_template' then 'design.template' else 'design' end;
begin
  if exists (select 1 from public.workspace where id = v_workspace) then
    insert into public.audit_event (workspace_id, actor_type, actor_user_id, membership_id, action, target_table, target_id)
    values (v_workspace, 'person', auth.uid(), private.my_membership_id(v_workspace),
      v_prefix || case when tg_op = 'DELETE' then '.delete' else '.create' end, tg_table_name, v_target);
  end if;
  return null;
end;
$$;
revoke all on function private.design_audit() from public, anon, authenticated, service_role;
create trigger design_audit after insert or delete on public.design
  for each row execute function private.design_audit();
create trigger design_template_audit after insert or delete on public.design_template
  for each row execute function private.design_audit();

alter table public.design enable row level security;
revoke all on table public.design from public, anon;
grant select, insert, update, delete on table public.design to authenticated, service_role;
revoke truncate, references, trigger, maintain on table public.design from anon, authenticated, service_role;

alter table public.design_template enable row level security;
revoke all on table public.design_template from public, anon;
grant select, insert, update, delete on table public.design_template to authenticated, service_role;
revoke truncate, references, trigger, maintain on table public.design_template from anon, authenticated, service_role;

create function private.design_can_edit(ws uuid, design_id uuid)
returns boolean language sql stable set search_path = ''
as $$
  select not private.is_agent() and (
    public.has_role(ws, '{owner,employee}')
    or (public.has_role(ws, '{contractor}') and public.can_access(ws, 'project', design_id))
  );
$$;
revoke all on function private.design_can_edit(uuid, uuid) from public, anon;
grant execute on function private.design_can_edit(uuid, uuid) to authenticated;

create policy design_select on public.design for select to authenticated
  using (public.can_access(workspace_id, 'project', id) and private.agent_allows(workspace_id, 'read'));
create policy design_insert on public.design for insert to authenticated
  with check (public.has_role(workspace_id, '{owner,employee}') and not private.is_agent());
create policy design_update on public.design for update to authenticated
  using (private.design_can_edit(workspace_id, id))
  with check (private.design_can_edit(workspace_id, id));
create policy design_delete on public.design for delete to authenticated
  using (public.has_role(workspace_id, '{owner,employee}') and not private.is_agent());

-- Plantillas: solo owner y employee humanos. Contractor, viewer y agentes no las ven.
create policy design_template_select on public.design_template for select to authenticated
  using (public.has_role(workspace_id, '{owner,employee}') and not private.is_agent());
create policy design_template_insert on public.design_template for insert to authenticated
  with check (public.has_role(workspace_id, '{owner,employee}') and not private.is_agent());
create policy design_template_update on public.design_template for update to authenticated
  using (public.has_role(workspace_id, '{owner,employee}') and not private.is_agent())
  with check (public.has_role(workspace_id, '{owner,employee}') and not private.is_agent());
create policy design_template_delete on public.design_template for delete to authenticated
  using (public.has_role(workspace_id, '{owner,employee}') and not private.is_agent());

-- Guardado con control de concurrencia optimista: solo escribe si la versión
-- guardada es la que el editor cargó. Si otra pestaña guardó antes, 40001.
-- p_title null conserva el título.
create function public.save_design(p_id uuid, p_expected_version integer, p_title text, p_document jsonb)
returns integer language plpgsql security invoker set search_path = ''
as $$
declare
  v_workspace uuid;
  v_version integer;
begin
  select d.workspace_id into v_workspace from public.design d where d.id = p_id;
  if not found or not private.design_can_edit(v_workspace, p_id) then
    raise exception 'Acceso denegado' using errcode = '42501';
  end if;
  update public.design d set document = p_document, title = coalesce(p_title, d.title), updated_by = auth.uid()
    where d.id = p_id and d.version = p_expected_version
    returning d.version into v_version;
  if not found then
    raise exception 'version_conflict' using errcode = '40001';
  end if;
  return v_version;
end;
$$;
revoke all on function public.save_design(uuid, integer, text, jsonb) from public, anon, service_role;
grant execute on function public.save_design(uuid, integer, text, jsonb) to authenticated;

-- Storage: imágenes de capas y exportaciones, en workspace_id/design_id/archivo.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('design-assets', 'design-assets', false, 20971520, array['image/png', 'image/jpeg'])
on conflict (id) do update set
  name = excluded.name,
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create function private.design_try_uuid(value text)
returns uuid language plpgsql immutable strict set search_path = ''
as $$
begin
  return value::uuid;
exception when invalid_text_representation then
  return null;
end;
$$;
revoke all on function private.design_try_uuid(text) from public, anon;
grant execute on function private.design_try_uuid(text) to authenticated;

-- Escritura en Storage: owner o employee del espacio de la primera carpeta;
-- contractor solo dentro de un diseño asignado (segunda carpeta). Nunca un agente.
create function private.design_storage_can_write(object_name text)
returns boolean language sql stable set search_path = ''
as $$
  select not private.is_agent() and (
    public.has_role(private.design_try_uuid((storage.foldername(object_name))[1]), '{owner,employee}')
    or exists (
      select 1 from public.design d
      where d.workspace_id = private.design_try_uuid((storage.foldername(object_name))[1])
        and d.id = private.design_try_uuid((storage.foldername(object_name))[2])
        and public.has_role(d.workspace_id, '{contractor}')
        and public.can_access(d.workspace_id, 'project', d.id)
    )
  );
$$;
revoke all on function private.design_storage_can_write(text) from public, anon;
grant execute on function private.design_storage_can_write(text) to authenticated;

create policy design_objects_select on storage.objects for select to authenticated
  using (
    bucket_id = 'design-assets'
    and (
      -- La SELECT de design (con su RLS) decide si el llamante ve ese diseño.
      exists (
        select 1 from public.design d
        where d.workspace_id = private.design_try_uuid((storage.foldername(name))[1])
          and d.id = private.design_try_uuid((storage.foldername(name))[2])
      )
      or (
        public.has_role(private.design_try_uuid((storage.foldername(name))[1]), '{owner,employee}')
        and private.agent_allows(private.design_try_uuid((storage.foldername(name))[1]), 'read')
      )
    )
  );

create policy design_objects_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'design-assets' and private.design_storage_can_write(name));

create policy design_objects_delete on storage.objects for delete to authenticated
  using (bucket_id = 'design-assets' and private.design_storage_can_write(name));
