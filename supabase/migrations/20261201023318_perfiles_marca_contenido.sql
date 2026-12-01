set search_path = '';

create table public.brand_profile (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspace(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80 and btrim(name) <> ''),
  slug text not null check (slug ~ '^[a-z0-9-]{1,40}$'),
  kind text not null default 'otra' check (kind in ('company_of_one', 'marca_personal', 'otra')),
  domain text check (
    char_length(domain) between 1 and 253
    and domain ~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$'
  ),
  workspace_email text check (workspace_email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
  voice text,
  voice_examples text[] not null default '{}',
  avoid text[] not null default '{}',
  contact_email text check (contact_email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
  is_default boolean not null default false,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  unique (workspace_id, slug)
);

create unique index brand_profile_one_default
  on public.brand_profile (workspace_id) where is_default;

alter table public.content_piece
  add column brand_profile_id uuid,
  add constraint content_piece_brand_profile_fk
    foreign key (workspace_id, brand_profile_id) references public.brand_profile(workspace_id, id)
    on delete set null (brand_profile_id);

create index content_piece_brand_profile_idx
  on public.content_piece (workspace_id, brand_profile_id) where brand_profile_id is not null;

create trigger brand_profile_set_updated_at
  before update on public.brand_profile
  for each row execute function public.set_updated_at();

create trigger brand_profile_audit
  after insert or update or delete on public.brand_profile
  for each row execute function private.crm_audit();

alter table public.brand_profile enable row level security;

create policy brand_profile_select on public.brand_profile
  for select to authenticated
  using (public.is_member(workspace_id) and private.agent_allows(workspace_id, 'read'));

create policy brand_profile_insert on public.brand_profile
  for insert to authenticated
  with check (public.has_role(workspace_id, '{owner,employee}') and not private.is_agent());

create policy brand_profile_update on public.brand_profile
  for update to authenticated
  using (public.has_role(workspace_id, '{owner,employee}') and not private.is_agent())
  with check (public.has_role(workspace_id, '{owner,employee}') and not private.is_agent());

-- Los perfiles se conservan para mantener la asociación y el historial de las piezas.
revoke all on public.brand_profile from public, anon, authenticated;
grant select on public.brand_profile to authenticated;
grant insert (workspace_id, name, slug, kind, domain, workspace_email, voice, voice_examples, avoid, contact_email, is_default),
      update (name, slug, kind, domain, workspace_email, voice, voice_examples, avoid, contact_email, is_default)
  on public.brand_profile to authenticated;
grant select, insert, update, delete on public.brand_profile to service_role;
revoke truncate, references, trigger, maintain on public.brand_profile from anon, authenticated;
