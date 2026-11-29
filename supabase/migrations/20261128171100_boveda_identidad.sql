create type public.identity_kind as enum ('photo', 'video', 'voice');
create type public.identity_purpose as enum ('avatar_visual', 'voice_clone', 'reference_only');

create table public.identity_item (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspace (id) on delete cascade,
  owner_membership_id uuid not null,
  kind public.identity_kind not null,
  label text not null constraint identity_item_label_check check (char_length(label) between 1 and 120),
  file_name text not null constraint identity_item_file_name_check
    check (char_length(file_name) between 1 and 150 and file_name !~ '[/[:cntrl:]]'),
  storage_path text not null unique,
  mime_type text not null constraint identity_item_mime_check check (mime_type in (
    'image/jpeg', 'image/png', 'image/webp', 'image/heic',
    'video/mp4', 'video/quicktime', 'video/webm',
    'audio/mpeg', 'audio/mp4', 'audio/wav', 'audio/webm', 'audio/ogg'
  )),
  size_bytes integer not null constraint identity_item_size_check check (size_bytes between 1 and 52428800),
  duration_seconds numeric,
  captured_on date,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  constraint identity_item_owner_fkey foreign key (workspace_id, owner_membership_id)
    references public.membership (workspace_id, id) on delete cascade,
  constraint identity_item_path_check
    check (storage_path = workspace_id::text || '/' || owner_membership_id::text || '/' || id::text || '/' || file_name),
  constraint identity_item_kind_check check (
    split_part(mime_type, '/', 1) = case kind when 'photo' then 'image' when 'video' then 'video' when 'voice' then 'audio' end
  )
);

create table public.identity_consent (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspace (id) on delete cascade,
  owner_membership_id uuid not null,
  purpose public.identity_purpose not null,
  granted boolean not null,
  decided_at timestamptz not null default now(),
  unique (owner_membership_id, purpose),
  constraint identity_consent_owner_fkey foreign key (workspace_id, owner_membership_id)
    references public.membership (workspace_id, id) on delete cascade
);

create index identity_item_owner_created_idx on public.identity_item (workspace_id, owner_membership_id, created_at desc);

create trigger identity_item_set_updated_at before update on public.identity_item
  for each row execute function public.set_updated_at();

alter table public.identity_item enable row level security;
alter table public.identity_consent enable row level security;
revoke all on table public.identity_item, public.identity_consent from public, anon;
grant select, insert, update, delete on table public.identity_item, public.identity_consent to authenticated, service_role;
revoke truncate, references, trigger, maintain on table public.identity_item, public.identity_consent from authenticated, service_role;

create policy identity_item_owner on public.identity_item for all to authenticated
  using (public.has_role(workspace_id, '{owner}') and private.is_own_membership(owner_membership_id) and not private.is_agent())
  with check (public.has_role(workspace_id, '{owner}') and private.is_own_membership(owner_membership_id) and not private.is_agent());
create policy identity_consent_owner on public.identity_consent for all to authenticated
  using (public.has_role(workspace_id, '{owner}') and private.is_own_membership(owner_membership_id) and not private.is_agent())
  with check (public.has_role(workspace_id, '{owner}') and private.is_own_membership(owner_membership_id) and not private.is_agent());

-- El historial del equipo no debe revelar que existe material en la bóveda.
create policy identity_audit_owner on public.audit_event as restrictive for select to authenticated
  using (
    action not like 'identity.%' or (
      public.has_role(workspace_id, '{owner}')
      and private.is_own_membership(membership_id)
      and not private.is_agent()
    )
  );

create function private.identity_audit_change()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_workspace uuid;
  v_id uuid;
  v_action text;
begin
  if tg_op = 'DELETE' then
    v_workspace := old.workspace_id;
    v_id := old.id;
  else
    v_workspace := new.workspace_id;
    v_id := new.id;
  end if;
  if tg_table_name = 'identity_item' then
    v_action := case when tg_op = 'DELETE' then 'identity.item.delete' else 'identity.item.create' end;
  elsif tg_op = 'DELETE' then
    if not old.granted then return null; end if;
    v_action := 'identity.consent.revoke';
  else
    v_action := case when new.granted then 'identity.consent.grant' else 'identity.consent.revoke' end;
  end if;
  if exists (select 1 from public.workspace where id = v_workspace) then
    insert into public.audit_event (workspace_id, actor_type, actor_user_id, membership_id, action, target_table, target_id)
    values (v_workspace, 'person', auth.uid(), private.my_membership_id(v_workspace), v_action, tg_table_name, v_id);
  end if;
  return null;
end;
$$;
revoke all on function private.identity_audit_change() from public, anon, authenticated, service_role;

create trigger identity_item_audit after insert or delete on public.identity_item
  for each row execute function private.identity_audit_change();
create trigger identity_consent_audit after insert or update or delete on public.identity_consent
  for each row execute function private.identity_audit_change();

-- El helper privilegiado acepta solo el id y vuelve a validar al solicitante.
create function private.identity_audit(p_item uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_item public.identity_item;
begin
  select * into v_item from public.identity_item i
    where i.id = p_item
      and public.has_role(i.workspace_id, '{owner}')
      and private.is_own_membership(i.owner_membership_id)
      and not private.is_agent();
  if not found then
    raise exception 'Acceso denegado' using errcode = '42501';
  end if;
  insert into public.audit_event (workspace_id, actor_type, actor_user_id, membership_id, action, target_table, target_id)
  values (v_item.workspace_id, 'person', auth.uid(), v_item.owner_membership_id, 'identity.item.view', 'identity_item', v_item.id);
end;
$$;
revoke all on function private.identity_audit(uuid) from public, anon, service_role;
grant execute on function private.identity_audit(uuid) to authenticated;

create function public.identity_log_view(p_item uuid)
returns text language plpgsql security invoker set search_path = ''
as $$
declare
  v_path text;
begin
  select i.storage_path into v_path from public.identity_item i where i.id = p_item;
  if not found then
    raise exception 'Acceso denegado' using errcode = '42501';
  end if;
  perform private.identity_audit(p_item);
  return v_path;
end;
$$;
revoke all on function public.identity_log_view(uuid) from public, anon, service_role;
grant execute on function public.identity_log_view(uuid) to authenticated;

create function public.identity_consent_active(p_purpose public.identity_purpose)
returns boolean language sql stable security invoker set search_path = ''
as $$
  select exists (select 1 from public.identity_consent c where c.purpose = p_purpose and c.granted);
$$;
revoke all on function public.identity_consent_active(public.identity_purpose) from public, anon, service_role;
grant execute on function public.identity_consent_active(public.identity_purpose) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('identity-vault', 'identity-vault', false, 52428800, array[
  'image/jpeg', 'image/png', 'image/webp', 'image/heic',
  'video/mp4', 'video/quicktime', 'video/webm',
  'audio/mpeg', 'audio/mp4', 'audio/wav', 'audio/webm', 'audio/ogg'
])
on conflict (id) do update set
  name = excluded.name, public = excluded.public,
  file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create function private.identity_try_uuid(value text)
returns uuid language plpgsql immutable strict set search_path = ''
as $$
begin
  return value::uuid;
exception when invalid_text_representation then
  return null;
end;
$$;
revoke all on function private.identity_try_uuid(text) from public, anon;
grant execute on function private.identity_try_uuid(text) to authenticated;

create function private.identity_owns_path(path text)
returns boolean language sql stable security invoker set search_path = ''
as $$
  select not private.is_agent() and exists (
    select 1 from public.membership m
    where m.workspace_id = private.identity_try_uuid((storage.foldername(path))[1])
      and m.id = private.identity_try_uuid((storage.foldername(path))[2])
      and public.has_role(m.workspace_id, '{owner}')
      and private.is_own_membership(m.id)
  );
$$;
revoke all on function private.identity_owns_path(text) from public, anon;
grant execute on function private.identity_owns_path(text) to authenticated;

create policy identity_objects_select on storage.objects for select to authenticated
  using (bucket_id = 'identity-vault' and private.identity_owns_path(name));
create policy identity_objects_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'identity-vault' and private.identity_owns_path(name));
create policy identity_objects_delete on storage.objects for delete to authenticated
  using (bucket_id = 'identity-vault' and private.identity_owns_path(name));
