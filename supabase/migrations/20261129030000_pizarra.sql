-- W1: pizarras (escenas de Excalidraw) guardadas por espacio.
-- La pizarra es el recurso compartible tipo 'project' (access_grant.resource_id = whiteboard.id).

create function private.whiteboard_scene_valid(scene jsonb)
returns boolean language sql immutable strict set search_path = ''
as $$
  -- coalesce: si falta una clave, jsonb_typeof da null y un check con null pasaría.
  select coalesce(jsonb_typeof(scene) = 'object'
    and jsonb_typeof(scene -> 'elements') = 'array'
    and jsonb_typeof(scene -> 'appState') = 'object'
    and jsonb_typeof(scene -> 'files') = 'object', false);
$$;
revoke all on function private.whiteboard_scene_valid(jsonb) from public, anon;
grant execute on function private.whiteboard_scene_valid(jsonb) to authenticated, service_role;

create table public.whiteboard (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspace (id) on delete cascade,
  title text not null constraint whiteboard_title_check check (char_length(btrim(title)) between 1 and 160),
  scene jsonb not null default '{"elements":[],"appState":{},"files":{}}'::jsonb
    constraint whiteboard_scene_shape_check check (private.whiteboard_scene_valid(scene))
    constraint whiteboard_scene_size_check check (pg_column_size(scene) <= 5242880),
  version integer not null default 1,
  archived_at timestamptz,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  updated_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id)
);

create index whiteboard_workspace_active_idx on public.whiteboard (workspace_id, archived_at, updated_at desc);

create trigger whiteboard_set_updated_at before update on public.whiteboard
  for each row execute function public.set_updated_at();

-- La versión solo la calcula la base: sube en 1 cuando cambia la escena.
-- El espacio y el autor no cambian después de crear la pizarra.
create function private.whiteboard_before_update()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.workspace_id is distinct from old.workspace_id then
    raise exception 'No se puede mover una pizarra a otro espacio' using errcode = '42501';
  end if;
  new.created_by := old.created_by;
  new.version := old.version;
  if new.scene is distinct from old.scene then
    new.version := old.version + 1;
    new.updated_by := coalesce(auth.uid(), new.updated_by);
  end if;
  return new;
end;
$$;
revoke all on function private.whiteboard_before_update() from public, anon, authenticated, service_role;
create trigger whiteboard_before_update before update on public.whiteboard
  for each row execute function private.whiteboard_before_update();

create function private.whiteboard_audit()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_workspace uuid := case when tg_op = 'DELETE' then old.workspace_id else new.workspace_id end;
  v_whiteboard uuid := case when tg_op = 'DELETE' then old.id else new.id end;
begin
  if exists (select 1 from public.workspace where id = v_workspace) then
    insert into public.audit_event (workspace_id, actor_type, actor_user_id, membership_id, action, target_table, target_id)
    values (v_workspace, 'person', auth.uid(), private.my_membership_id(v_workspace),
      case when tg_op = 'DELETE' then 'whiteboard.delete' else 'whiteboard.create' end, 'whiteboard', v_whiteboard);
  end if;
  return null;
end;
$$;
revoke all on function private.whiteboard_audit() from public, anon, authenticated, service_role;
create trigger whiteboard_audit after insert or delete on public.whiteboard
  for each row execute function private.whiteboard_audit();

alter table public.whiteboard enable row level security;
revoke all on table public.whiteboard from public, anon;
grant select, insert, update, delete on table public.whiteboard to authenticated, service_role;
revoke truncate, references, trigger, maintain on table public.whiteboard from anon, authenticated, service_role;

create function private.whiteboard_can_edit(ws uuid, whiteboard_id uuid)
returns boolean language sql stable set search_path = ''
as $$
  select not private.is_agent() and (
    public.has_role(ws, '{owner,employee}')
    or (public.has_role(ws, '{contractor}') and public.can_access(ws, 'project', whiteboard_id))
  );
$$;
revoke all on function private.whiteboard_can_edit(uuid, uuid) from public, anon;
grant execute on function private.whiteboard_can_edit(uuid, uuid) to authenticated;

create policy whiteboard_select on public.whiteboard for select to authenticated
  using (public.can_access(workspace_id, 'project', id) and private.agent_allows(workspace_id, 'read'));
create policy whiteboard_insert on public.whiteboard for insert to authenticated
  with check (public.has_role(workspace_id, '{owner,employee}') and not private.is_agent());
create policy whiteboard_update on public.whiteboard for update to authenticated
  using (private.whiteboard_can_edit(workspace_id, id))
  with check (private.whiteboard_can_edit(workspace_id, id));
create policy whiteboard_delete on public.whiteboard for delete to authenticated
  using (public.has_role(workspace_id, '{owner,employee}') and not private.is_agent());

-- Guardado con control de concurrencia optimista: solo escribe si la versión
-- guardada es la que el editor cargó. Si otra pestaña guardó antes, 40001.
create function public.save_whiteboard(p_id uuid, p_expected_version integer, p_scene jsonb)
returns integer language plpgsql security invoker set search_path = ''
as $$
declare
  v_workspace uuid;
  v_version integer;
begin
  select w.workspace_id into v_workspace from public.whiteboard w where w.id = p_id;
  if not found or not private.whiteboard_can_edit(v_workspace, p_id) then
    raise exception 'Acceso denegado' using errcode = '42501';
  end if;
  update public.whiteboard w set scene = p_scene, updated_by = auth.uid()
    where w.id = p_id and w.version = p_expected_version
    returning w.version into v_version;
  if not found then
    raise exception 'version_conflict' using errcode = '40001';
  end if;
  return v_version;
end;
$$;
revoke all on function public.save_whiteboard(uuid, integer, jsonb) from public, anon, service_role;
grant execute on function public.save_whiteboard(uuid, integer, jsonb) to authenticated;
