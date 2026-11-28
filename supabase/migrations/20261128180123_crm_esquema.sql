-- C1 — CRM: empresas, contactos, oportunidades y conversaciones.
-- Aislamiento por workspace (FK compuestas) y por cliente asignado (G4):
-- el «cliente» de G4 es company (access_grant.resource_type = 'client',
-- resource_id = company.id). Los agentes solo leen (scope 'read'); no escriben.

-- ---------------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------------

create type public.opportunity_stage as enum ('contacto', 'conversacion', 'propuesta', 'ganada', 'perdida');
create type public.evidence_type as enum ('observed', 'self_reported', 'measured');

-- ---------------------------------------------------------------------------
-- Tablas
-- ---------------------------------------------------------------------------

create table public.company (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspace (id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  website text,
  notes text,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id)
);

create table public.contact (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspace (id) on delete cascade,
  company_id uuid,
  full_name text not null check (length(trim(full_name)) > 0),
  email text check (email is null or (email = lower(email) and position('@' in email) > 1)),
  phone text,
  -- Fuente de llegada (referido, web, evento, importación...).
  source text,
  notes text,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  foreign key (workspace_id, company_id)
    references public.company (workspace_id, id) on delete set null (company_id)
);

-- Las FK de opportunity e interaction hacia company/contact son NO ACTION:
-- borrar una empresa o contacto con oportunidades o conversaciones falla en vez
-- de perder datos. Al borrar el workspace la cascada se lleva todo en la misma
-- sentencia y la comprobación al final de la sentencia pasa.
create table public.opportunity (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspace (id) on delete cascade,
  contact_id uuid,
  company_id uuid,
  title text not null check (length(trim(title)) > 0),
  stage public.opportunity_stage not null default 'contacto',
  amount numeric(12, 2) check (amount is null or amount >= 0),
  currency char(3) check (currency is null or currency ~ '^[A-Z]{3}$'),
  lost_reason text,
  paused_until date,
  pause_reason text,
  -- Lo pone el trigger al pasar a ganada o perdida.
  closed_at timestamptz,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  foreign key (workspace_id, contact_id) references public.contact (workspace_id, id),
  foreign key (workspace_id, company_id) references public.company (workspace_id, id),
  constraint opportunity_contact_or_company check (contact_id is not null or company_id is not null),
  constraint opportunity_currency_with_amount check (amount is null or currency is not null),
  constraint opportunity_lost_reason check (
    stage <> 'perdida' or length(trim(coalesce(lost_reason, ''))) > 0
  )
);

create table public.interaction (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspace (id) on delete cascade,
  contact_id uuid not null,
  opportunity_id uuid,
  occurred_at timestamptz not null default now(),
  channel text,
  summary text not null check (length(trim(summary)) > 0),
  outcome text,
  evidence_type public.evidence_type not null default 'observed',
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  foreign key (workspace_id, contact_id) references public.contact (workspace_id, id),
  foreign key (workspace_id, opportunity_id)
    references public.opportunity (workspace_id, id) on delete set null (opportunity_id)
);

-- ---------------------------------------------------------------------------
-- Índices (unique (workspace_id, id) ya cubre workspace_id).
-- ---------------------------------------------------------------------------

create index contact_company_idx on public.contact (workspace_id, company_id);
create index opportunity_company_idx on public.opportunity (workspace_id, company_id);
create index opportunity_contact_idx on public.opportunity (workspace_id, contact_id);
create index opportunity_stage_idx on public.opportunity (workspace_id, stage);
create index interaction_contact_idx on public.interaction (workspace_id, contact_id, occurred_at desc);
create index interaction_opportunity_idx on public.interaction (workspace_id, opportunity_id);

-- ---------------------------------------------------------------------------
-- Triggers de datos
-- ---------------------------------------------------------------------------

create trigger company_set_updated_at
  before update on public.company
  for each row execute function public.set_updated_at();
create trigger contact_set_updated_at
  before update on public.contact
  for each row execute function public.set_updated_at();
create trigger opportunity_set_updated_at
  before update on public.opportunity
  for each row execute function public.set_updated_at();
create trigger interaction_set_updated_at
  before update on public.interaction
  for each row execute function public.set_updated_at();

-- created_by: la persona de la sesión al crear; no cambia después.
create function private.crm_stamp_created_by()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null then
      new.created_by := auth.uid();
    end if;
  else
    new.created_by := old.created_by;
  end if;
  return new;
end;
$$;

revoke all on function private.crm_stamp_created_by() from public, anon, authenticated;

create trigger company_stamp_created_by
  before insert or update on public.company
  for each row execute function private.crm_stamp_created_by();
create trigger contact_stamp_created_by
  before insert or update on public.contact
  for each row execute function private.crm_stamp_created_by();
create trigger opportunity_stamp_created_by
  before insert or update on public.opportunity
  for each row execute function private.crm_stamp_created_by();
create trigger interaction_stamp_created_by
  before insert or update on public.interaction
  for each row execute function private.crm_stamp_created_by();

-- opportunity: copia la empresa del contacto si no llega company_id
-- y gestiona closed_at (el cliente no lo escribe).
create function private.opportunity_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.company_id is null
     and new.contact_id is not null
     and (tg_op = 'INSERT' or new.contact_id is distinct from old.contact_id) then
    select c.company_id
      into new.company_id
      from public.contact c
     where c.workspace_id = new.workspace_id
       and c.id = new.contact_id;
  end if;

  if new.stage in ('ganada', 'perdida') then
    if tg_op = 'INSERT' or old.stage is distinct from new.stage then
      new.closed_at := now();
    else
      new.closed_at := old.closed_at;
    end if;
  else
    new.closed_at := null;
  end if;

  return new;
end;
$$;

revoke all on function private.opportunity_before_write() from public, anon, authenticated;

create trigger opportunity_before_write
  before insert or update on public.opportunity
  for each row execute function private.opportunity_before_write();

-- ---------------------------------------------------------------------------
-- Auditoría: crm.<tabla>.<insert|update|delete> con persona, miembro y hora.
-- Si el workspace ya no existe (borrado en cascada) no escribe.
-- ---------------------------------------------------------------------------

create function private.crm_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ws uuid;
  v_id uuid;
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

  insert into public.audit_event (
    workspace_id, actor_type, actor_user_id, membership_id, agent_grant_id,
    action, target_table, target_id
  ) values (
    v_ws,
    case when v_agent is null then 'person'::public.actor_type else 'agent'::public.actor_type end,
    auth.uid(),
    private.my_membership_id(v_ws),
    v_agent,
    'crm.' || tg_table_name || '.' || lower(tg_op),
    tg_table_name,
    v_id
  );

  return null;
end;
$$;

revoke all on function private.crm_audit() from public, anon, authenticated;

create trigger company_audit
  after insert or update or delete on public.company
  for each row execute function private.crm_audit();
create trigger contact_audit
  after insert or update or delete on public.contact
  for each row execute function private.crm_audit();
create trigger opportunity_audit
  after insert or update or delete on public.opportunity
  for each row execute function private.crm_audit();
create trigger interaction_audit
  after insert or update or delete on public.interaction
  for each row execute function private.crm_audit();

-- audit_event sigue siendo inmutable, salvo la cascada al borrar su workspace
-- (antes, un workspace con eventos no se podía borrar). TRUNCATE sigue bloqueado.
create or replace function public.audit_event_immutable()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE'
     and not exists (select 1 from public.workspace w where w.id = old.workspace_id) then
    return old;
  end if;
  raise exception 'audit_event es inmutable';
end;
$$;

revoke all on function public.audit_event_immutable() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Helpers de alcance (security definer, search_path vacío).
-- ---------------------------------------------------------------------------

-- Sin empresa: solo owner y employee. Con empresa: can_access 'client'.
create function private.crm_can_read(ws uuid, company uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when company is null then public.has_role(ws, '{owner,employee}')
    else public.can_access(ws, 'client', company)
  end;
$$;

-- Igual que leer, pero nunca viewer ni agente.
create function private.crm_can_write(ws uuid, company uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not private.is_agent()
     and public.has_role(ws, '{owner,employee,contractor}')
     and private.crm_can_read(ws, company);
$$;

-- Una conversación (y el contacto de una oportunidad) toma el alcance del contacto.
create function private.crm_can_read_contact(ws uuid, contact uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.contact c
     where c.workspace_id = ws
       and c.id = contact
       and private.crm_can_read(ws, c.company_id)
  );
$$;

create function private.crm_can_write_contact(ws uuid, contact uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.contact c
     where c.workspace_id = ws
       and c.id = contact
       and private.crm_can_write(ws, c.company_id)
  );
$$;

create function private.crm_can_read_opportunity(ws uuid, opp uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.opportunity o
     where o.workspace_id = ws
       and o.id = opp
       and private.crm_can_read(ws, o.company_id)
  );
$$;

revoke all on function private.crm_can_read(uuid, uuid) from public, anon;
revoke all on function private.crm_can_write(uuid, uuid) from public, anon;
revoke all on function private.crm_can_read_contact(uuid, uuid) from public, anon;
revoke all on function private.crm_can_write_contact(uuid, uuid) from public, anon;
revoke all on function private.crm_can_read_opportunity(uuid, uuid) from public, anon;
grant execute on function private.crm_can_read(uuid, uuid) to authenticated;
grant execute on function private.crm_can_write(uuid, uuid) to authenticated;
grant execute on function private.crm_can_read_contact(uuid, uuid) to authenticated;
grant execute on function private.crm_can_write_contact(uuid, uuid) to authenticated;
grant execute on function private.crm_can_read_opportunity(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- RLS y políticas
-- ---------------------------------------------------------------------------

alter table public.company enable row level security;
alter table public.contact enable row level security;
alter table public.opportunity enable row level security;
alter table public.interaction enable row level security;

-- company -------------------------------------------------------------------
create policy company_select on public.company
  for select to authenticated
  using (private.crm_can_read(workspace_id, id) and private.agent_allows(workspace_id, 'read'));

-- Solo owner o employee crean empresas; el contractor edita la asignada.
create policy company_insert on public.company
  for insert to authenticated
  with check (public.has_role(workspace_id, '{owner,employee}') and not private.is_agent());

create policy company_update on public.company
  for update to authenticated
  using (private.crm_can_write(workspace_id, id))
  with check (private.crm_can_write(workspace_id, id));

create policy company_delete on public.company
  for delete to authenticated
  using (public.has_role(workspace_id, '{owner,employee}') and not private.is_agent());

-- contact -------------------------------------------------------------------
create policy contact_select on public.contact
  for select to authenticated
  using (private.crm_can_read(workspace_id, company_id) and private.agent_allows(workspace_id, 'read'));

create policy contact_insert on public.contact
  for insert to authenticated
  with check (private.crm_can_write(workspace_id, company_id));

create policy contact_update on public.contact
  for update to authenticated
  using (private.crm_can_write(workspace_id, company_id))
  with check (private.crm_can_write(workspace_id, company_id));

create policy contact_delete on public.contact
  for delete to authenticated
  using (public.has_role(workspace_id, '{owner,employee}') and not private.is_agent());

-- opportunity ---------------------------------------------------------------
-- company_id ya viene completado por el trigger cuando solo llega contact_id.
create policy opportunity_select on public.opportunity
  for select to authenticated
  using (private.crm_can_read(workspace_id, company_id) and private.agent_allows(workspace_id, 'read'));

create policy opportunity_insert on public.opportunity
  for insert to authenticated
  with check (
    private.crm_can_write(workspace_id, company_id)
    and (contact_id is null or private.crm_can_read_contact(workspace_id, contact_id))
  );

create policy opportunity_update on public.opportunity
  for update to authenticated
  using (private.crm_can_write(workspace_id, company_id))
  with check (
    private.crm_can_write(workspace_id, company_id)
    and (contact_id is null or private.crm_can_read_contact(workspace_id, contact_id))
  );

create policy opportunity_delete on public.opportunity
  for delete to authenticated
  using (public.has_role(workspace_id, '{owner,employee}') and not private.is_agent());

-- interaction ---------------------------------------------------------------
create policy interaction_select on public.interaction
  for select to authenticated
  using (
    private.crm_can_read_contact(workspace_id, contact_id)
    and private.agent_allows(workspace_id, 'read')
  );

create policy interaction_insert on public.interaction
  for insert to authenticated
  with check (
    private.crm_can_write_contact(workspace_id, contact_id)
    and (opportunity_id is null or private.crm_can_read_opportunity(workspace_id, opportunity_id))
  );

create policy interaction_update on public.interaction
  for update to authenticated
  using (private.crm_can_write_contact(workspace_id, contact_id))
  with check (
    private.crm_can_write_contact(workspace_id, contact_id)
    and (opportunity_id is null or private.crm_can_read_opportunity(workspace_id, opportunity_id))
  );

create policy interaction_delete on public.interaction
  for delete to authenticated
  using (public.has_role(workspace_id, '{owner,employee}') and not private.is_agent());

-- ---------------------------------------------------------------------------
-- GRANT del Data API (mismo patrón que 20261128150000_grants_data_api.sql). anon nada.
-- ---------------------------------------------------------------------------

revoke all on public.company, public.contact, public.opportunity, public.interaction from anon;

grant select, insert, update, delete on
  public.company, public.contact, public.opportunity, public.interaction
to authenticated, service_role;

revoke truncate, references, trigger, maintain on
  public.company, public.contact, public.opportunity, public.interaction
from anon, authenticated;
