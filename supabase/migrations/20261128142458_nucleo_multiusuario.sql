-- N1 — Núcleo multiusuario
-- Tablas del Núcleo, funciones comunes y RLS activado SIN políticas.
-- Las políticas por rol llegan en N1b (migración nueva). Hasta entonces,
-- anon y authenticated no ven ninguna fila; solo service role.
-- Matriz de referencia: docs/specs/G4-matriz-permisos.md

-- ---------------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------------

create type public.member_role as enum ('owner', 'employee', 'contractor', 'viewer');
create type public.membership_status as enum ('invited', 'active', 'revoked');
create type public.invitation_status as enum ('pending', 'accepted', 'revoked', 'expired');
create type public.resource_type as enum ('client', 'project');
create type public.proposal_status as enum ('pending', 'approved', 'rejected');
create type public.actor_type as enum ('person', 'agent');

-- ---------------------------------------------------------------------------
-- Tablas
-- ---------------------------------------------------------------------------

create table public.workspace (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  created_by uuid not null references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.membership (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspace (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.member_role not null,
  status public.membership_status not null default 'invited',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, user_id),
  -- Permite FKs compuestas que garantizan el mismo workspace.
  unique (workspace_id, id)
);

create table public.invitation (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspace (id) on delete cascade,
  email text not null check (email = lower(email) and position('@' in email) > 1),
  role public.member_role not null check (role <> 'owner'),
  -- Solo el hash del token; el token en claro nunca se guarda.
  token_hash text not null unique,
  status public.invitation_status not null default 'pending',
  invited_by uuid not null references auth.users (id),
  expires_at timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);

create unique index invitation_one_pending_per_email
  on public.invitation (workspace_id, email)
  where status = 'pending';

create table public.access_grant (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspace (id) on delete cascade,
  membership_id uuid not null,
  resource_type public.resource_type not null,
  resource_id uuid not null,
  granted_by uuid not null references auth.users (id),
  created_at timestamptz not null default now(),
  foreign key (workspace_id, membership_id)
    references public.membership (workspace_id, id) on delete cascade,
  unique (membership_id, resource_type, resource_id)
);

create index access_grant_resource_idx
  on public.access_grant (workspace_id, resource_type, resource_id);

create table public.approval_delegation (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspace (id) on delete cascade,
  delegate_membership_id uuid not null,
  -- Tipo de change_proposal que el delegado puede aprobar. Cobros y pagos no se delegan.
  proposal_type text not null
    check (proposal_type <> '' and proposal_type not in ('charge', 'payment')),
  granted_by uuid not null references auth.users (id),
  valid_from timestamptz not null default now(),
  valid_until timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (workspace_id, delegate_membership_id)
    references public.membership (workspace_id, id) on delete cascade,
  check (valid_until is null or valid_until > valid_from)
);

create index approval_delegation_delegate_idx
  on public.approval_delegation (delegate_membership_id, proposal_type);

create table public.agent_grant (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspace (id) on delete cascade,
  -- Miembro en cuyo nombre actúa el agente. Nunca puede más que él.
  on_behalf_of uuid not null,
  name text not null check (length(trim(name)) > 0),
  -- Acciones permitidas por la concesión (se intersectan con las del miembro).
  scopes text[] not null default '{}',
  created_by uuid not null references auth.users (id),
  expires_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (workspace_id, on_behalf_of)
    references public.membership (workspace_id, id) on delete cascade,
  unique (workspace_id, id)
);

create index agent_grant_member_idx on public.agent_grant (on_behalf_of);

create table public.change_proposal (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspace (id) on delete cascade,
  proposal_type text not null check (proposal_type <> ''),
  resource_type public.resource_type not null,
  resource_id uuid not null,
  payload jsonb not null default '{}'::jsonb,
  status public.proposal_status not null default 'pending',
  proposed_by uuid not null,
  proposed_via_agent_grant uuid,
  decided_by uuid,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (workspace_id, proposed_by)
    references public.membership (workspace_id, id),
  foreign key (workspace_id, proposed_via_agent_grant)
    references public.agent_grant (workspace_id, id),
  foreign key (workspace_id, decided_by)
    references public.membership (workspace_id, id),
  check ((status = 'pending') = (decided_by is null and decided_at is null))
);

create index change_proposal_ws_status_idx
  on public.change_proposal (workspace_id, status);
create index change_proposal_resource_idx
  on public.change_proposal (workspace_id, resource_type, resource_id);

create table public.audit_event (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references public.workspace (id) on delete cascade,
  actor_type public.actor_type not null,
  actor_user_id uuid references auth.users (id),
  membership_id uuid,
  agent_grant_id uuid,
  action text not null check (action <> ''),
  target_table text,
  target_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  foreign key (workspace_id, membership_id)
    references public.membership (workspace_id, id),
  foreign key (workspace_id, agent_grant_id)
    references public.agent_grant (workspace_id, id),
  check (actor_type = 'person' or agent_grant_id is not null)
);

create index audit_event_ws_created_idx
  on public.audit_event (workspace_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------

create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger workspace_set_updated_at
  before update on public.workspace
  for each row execute function public.set_updated_at();

create trigger membership_set_updated_at
  before update on public.membership
  for each row execute function public.set_updated_at();

-- audit_event es solo de inserción (también para service role).
create function public.audit_event_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'audit_event es inmutable';
end;
$$;

create trigger audit_event_no_update
  before update or delete on public.audit_event
  for each row execute function public.audit_event_immutable();

create trigger audit_event_no_truncate
  before truncate on public.audit_event
  for each statement execute function public.audit_event_immutable();

-- Al revocar una membresía se revocan sus agent_grant.
create function public.revoke_agent_grants_on_membership_revoke()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.agent_grant
     set revoked_at = now()
   where on_behalf_of = new.id
     and revoked_at is null;
  return new;
end;
$$;

create trigger membership_revoke_agent_grants
  after update of status on public.membership
  for each row
  when (new.status = 'revoked' and old.status is distinct from 'revoked')
  execute function public.revoke_agent_grants_on_membership_revoke();

revoke execute on function public.revoke_agent_grants_on_membership_revoke() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Funciones comunes (las usarán las políticas de N1b).
-- security definer para no recursar sobre la RLS de membership.
-- ---------------------------------------------------------------------------

create function public.is_member(ws uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.membership m
     where m.workspace_id = ws
       and m.user_id = auth.uid()
       and m.status = 'active'
  );
$$;

create function public.has_role(ws uuid, roles public.member_role[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.membership m
     where m.workspace_id = ws
       and m.user_id = auth.uid()
       and m.status = 'active'
       and m.role = any (roles)
  );
$$;

-- owner y employee ven todo el workspace; contractor y viewer solo su access_grant.
create function public.can_access(ws uuid, rtype public.resource_type, rid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.membership m
     where m.workspace_id = ws
       and m.user_id = auth.uid()
       and m.status = 'active'
       and (
         m.role in ('owner', 'employee')
         or exists (
           select 1
             from public.access_grant g
            where g.membership_id = m.id
              and g.resource_type = rtype
              and g.resource_id = rid
         )
       )
  );
$$;

revoke execute on function public.is_member(uuid) from public, anon;
revoke execute on function public.has_role(uuid, public.member_role[]) from public, anon;
revoke execute on function public.can_access(uuid, public.resource_type, uuid) from public, anon;
grant execute on function public.is_member(uuid) to authenticated;
grant execute on function public.has_role(uuid, public.member_role[]) to authenticated;
grant execute on function public.can_access(uuid, public.resource_type, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- RLS: activado en todas las tablas, sin políticas (deniega todo al cliente).
-- N1b agrega las políticas por rol en una migración nueva.
-- ---------------------------------------------------------------------------

alter table public.workspace enable row level security;
alter table public.membership enable row level security;
alter table public.invitation enable row level security;
alter table public.access_grant enable row level security;
alter table public.approval_delegation enable row level security;
alter table public.agent_grant enable row level security;
alter table public.change_proposal enable row level security;
alter table public.audit_event enable row level security;

-- audit_event: el cliente nunca escribe; solo sistema (service role o triggers).
revoke insert, update, delete, truncate on public.audit_event from anon, authenticated;
