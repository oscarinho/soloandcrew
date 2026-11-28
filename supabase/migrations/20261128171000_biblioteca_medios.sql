-- X1 — Biblioteca de medios privada, con el alcance de proyectos de G4.

create type public.media_kind as enum ('image', 'video', 'audio');
create type public.media_origin as enum ('uploaded', 'generated', 'imported');

create function private.media_tags_valid(tags text[])
returns boolean
language sql
immutable
strict
set search_path = ''
as $$
  select cardinality(tags) <= 20
    and coalesce(array_ndims(tags), 1) = 1
    and not exists (
      select 1 from unnest(tags) as tag(value)
      where value is null or char_length(value) not between 1 and 40 or value <> lower(value)
    );
$$;

revoke all on function private.media_tags_valid(text[]) from public, anon;
grant execute on function private.media_tags_valid(text[]) to authenticated, service_role;

create table public.media_asset (
  id uuid default gen_random_uuid() constraint media_asset_pkey primary key,
  workspace_id uuid not null constraint media_asset_workspace_id_fkey
    references public.workspace (id) on delete cascade,
  kind public.media_kind not null,
  origin public.media_origin not null default 'uploaded',
  title text not null constraint media_asset_title_check check (char_length(title) between 1 and 200),
  description text,
  file_name text not null constraint media_asset_file_name_check
    check (char_length(file_name) between 1 and 150 and file_name !~ '[/[:cntrl:]]'),
  storage_path text not null constraint media_asset_storage_path_key unique,
  mime_type text not null,
  size_bytes integer not null constraint media_asset_size_check check (size_bytes between 1 and 52428800),
  width integer,
  height integer,
  duration_seconds numeric,
  tags text[] not null default '{}' constraint media_asset_tags_check check (private.media_tags_valid(tags)),
  generation_meta jsonb not null default '{}',
  archived_at timestamptz,
  created_by uuid default auth.uid() constraint media_asset_created_by_fkey
    references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint media_asset_workspace_id_id_key unique (workspace_id, id),
  constraint media_asset_path_check check (storage_path = workspace_id::text || '/' || id::text || '/' || file_name),
  constraint media_asset_mime_check check (mime_type in (
    'image/png', 'image/jpeg', 'image/webp', 'image/gif',
    'video/mp4', 'video/webm', 'video/quicktime',
    'audio/mpeg', 'audio/mp4', 'audio/wav', 'audio/webm', 'audio/ogg'
  )),
  constraint media_asset_kind_check check (kind::text = split_part(mime_type, '/', 1))
);

create index media_asset_workspace_kind_idx on public.media_asset (workspace_id, kind);
create index media_asset_workspace_created_idx on public.media_asset (workspace_id, created_at desc);
create index media_asset_tags_idx on public.media_asset using gin (tags);

create trigger media_asset_set_updated_at before update on public.media_asset
  for each row execute function public.set_updated_at();

alter table public.media_asset enable row level security;
revoke all on table public.media_asset from public, anon;
grant select, insert, update, delete on table public.media_asset to authenticated, service_role;
revoke truncate, references, trigger, maintain on table public.media_asset from authenticated, service_role;

create policy media_asset_select on public.media_asset for select to authenticated
  using (public.can_access(workspace_id, 'project', id) and private.agent_allows(workspace_id, 'read'));

create policy media_asset_insert on public.media_asset for insert to authenticated
  with check (public.has_role(workspace_id, '{owner,employee}') and not private.is_agent());

create policy media_asset_update on public.media_asset for update to authenticated
  using (public.has_role(workspace_id, '{owner,employee}') and not private.is_agent())
  with check (public.has_role(workspace_id, '{owner,employee}') and not private.is_agent());

create policy media_asset_delete on public.media_asset for delete to authenticated
  using (public.has_role(workspace_id, '{owner,employee}') and not private.is_agent());

create function private.media_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  asset public.media_asset;
  event_action text;
begin
  if tg_op = 'DELETE' then
    asset := old;
    event_action := 'media.delete';
  else
    asset := new;
    event_action := 'media.create';
  end if;

  if exists (select 1 from public.workspace where id = asset.workspace_id) then
    insert into public.audit_event (
      workspace_id, actor_type, actor_user_id, membership_id, action, target_table, target_id
    ) values (
      asset.workspace_id, 'person', auth.uid(), private.my_membership_id(asset.workspace_id),
      event_action, 'media_asset', asset.id
    );
  end if;

  return null;
end;
$$;

revoke all on function private.media_audit() from public, anon, authenticated, service_role;

create trigger media_asset_audit after insert or delete on public.media_asset
  for each row execute function private.media_audit();

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media-library', 'media-library', false, 52428800, array[
  'image/png', 'image/jpeg', 'image/webp', 'image/gif',
  'video/mp4', 'video/webm', 'video/quicktime',
  'audio/mpeg', 'audio/mp4', 'audio/wav', 'audio/webm', 'audio/ogg'
])
on conflict (id) do update set
  name = excluded.name,
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create function private.media_try_uuid(value text)
returns uuid
language plpgsql
immutable
strict
set search_path = ''
as $$
begin
  return value::uuid;
exception when invalid_text_representation then
  return null;
end;
$$;

revoke all on function private.media_try_uuid(text) from public, anon;
grant execute on function private.media_try_uuid(text) to authenticated;

create policy media_objects_select on storage.objects for select to authenticated
  using (
    bucket_id = 'media-library'
    and exists (select 1 from public.media_asset where storage_path = objects.name)
  );

create policy media_objects_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'media-library'
    and public.has_role(private.media_try_uuid((storage.foldername(name))[1]), '{owner,employee}')
    and not private.is_agent()
  );

create policy media_objects_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'media-library'
    and public.has_role(private.media_try_uuid((storage.foldername(name))[1]), '{owner,employee}')
    and not private.is_agent()
  );
