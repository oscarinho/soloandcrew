-- C3b — Tareas y seguimientos. Una tarea es un solo registro: se ve en Hoy, en la
-- lista y en el tablero, y puede colgar de un contacto u oportunidad.
-- Alcance igual que C1 (company_id + private.crm_can_read/crm_can_write) y,
-- además, el asignado ve y actualiza sus propias tareas. Los agentes solo leen.

create type public.task_status as enum ('pendiente', 'en_curso', 'hecho');

create table public.task (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspace (id) on delete cascade,
  title text not null check (length(trim(title)) > 0),
  notes text,
  status public.task_status not null default 'pendiente',
  -- Tarea de día completo: fecha local (zona del perfil), sin hora.
  due_on date,
  assignee_membership_id uuid,
  contact_id uuid,
  opportunity_id uuid,
  company_id uuid,
  -- Lo pone el trigger al pasar a hecho; lo limpia si vuelve atrás.
  completed_at timestamptz,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  foreign key (workspace_id, assignee_membership_id)
    references public.membership (workspace_id, id) on delete set null (assignee_membership_id),
  -- Contacto y oportunidad NO ACTION, como en C1: no se pierden seguimientos al borrar.
  foreign key (workspace_id, contact_id) references public.contact (workspace_id, id),
  foreign key (workspace_id, opportunity_id) references public.opportunity (workspace_id, id),
  foreign key (workspace_id, company_id)
    references public.company (workspace_id, id) on delete set null (company_id)
);

create index task_status_due_idx on public.task (workspace_id, status, due_on);
create index task_assignee_idx on public.task (workspace_id, assignee_membership_id);
create index task_contact_idx on public.task (workspace_id, contact_id);
create index task_opportunity_idx on public.task (workspace_id, opportunity_id);
create index task_company_idx on public.task (workspace_id, company_id);

-- ---------------------------------------------------------------------------
-- Triggers de datos
-- ---------------------------------------------------------------------------

create trigger task_set_updated_at
  before update on public.task
  for each row execute function public.set_updated_at();

create trigger task_stamp_created_by
  before insert or update on public.task
  for each row execute function private.crm_stamp_created_by();

-- company_id heredado, completed_at y protección de enlaces.
create function private.task_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- company_id: de la oportunidad y, si no, del contacto, cuando llega vacío.
  if new.company_id is null
     and (tg_op = 'INSERT'
          or new.opportunity_id is distinct from old.opportunity_id
          or new.contact_id is distinct from old.contact_id) then
    if new.opportunity_id is not null then
      select o.company_id
        into new.company_id
        from public.opportunity o
       where o.workspace_id = new.workspace_id
         and o.id = new.opportunity_id;
    end if;
    if new.company_id is null and new.contact_id is not null then
      select c.company_id
        into new.company_id
        from public.contact c
       where c.workspace_id = new.workspace_id
         and c.id = new.contact_id;
    end if;
  end if;

  if new.status = 'hecho' then
    if tg_op = 'INSERT' or old.status is distinct from new.status then
      new.completed_at := now();
    else
      new.completed_at := old.completed_at;
    end if;
  else
    new.completed_at := null;
  end if;

  -- Quien no escribe en la empresa de antes y en la de después (camino C1) solo
  -- actualiza por ser el asignado: cambia título, notas, estado y fecha, no enlaces.
  -- Sin auth.uid() (service role) no aplica.
  if tg_op = 'UPDATE'
     and auth.uid() is not null
     and not (private.crm_can_write(old.workspace_id, old.company_id)
              and private.crm_can_write(new.workspace_id, new.company_id))
     and (new.workspace_id is distinct from old.workspace_id
          or new.company_id is distinct from old.company_id
          or new.contact_id is distinct from old.contact_id
          or new.opportunity_id is distinct from old.opportunity_id
          or new.assignee_membership_id is distinct from old.assignee_membership_id) then
    raise exception 'Sin permiso para cambiar los enlaces de la tarea'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

revoke all on function private.task_before_write() from public, anon, authenticated;

create trigger task_before_write
  before insert or update on public.task
  for each row execute function private.task_before_write();

-- Auditoría como en C1: crm.task.<insert|update|delete>.
create trigger task_audit
  after insert or update or delete on public.task
  for each row execute function private.crm_audit();

-- ---------------------------------------------------------------------------
-- Helpers de alcance
-- ---------------------------------------------------------------------------

-- La tarea está asignada a la membresía activa de la persona de la sesión.
create function private.task_is_mine(ws uuid, assignee uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select assignee is not null and assignee = private.my_membership_id(ws);
$$;

revoke all on function private.task_is_mine(uuid, uuid) from public, anon;
grant execute on function private.task_is_mine(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table public.task enable row level security;

-- Alcance C1 por empresa, o asignada a mí. Agente: solo con scope 'read'.
create policy task_select on public.task
  for select to authenticated
  using (
    (private.crm_can_read(workspace_id, company_id) or private.task_is_mine(workspace_id, assignee_membership_id))
    and private.agent_allows(workspace_id, 'read')
  );

-- Crear: camino C1 (nunca viewer ni agente) y enlaces visibles.
create policy task_insert on public.task
  for insert to authenticated
  with check (
    private.crm_can_write(workspace_id, company_id)
    and (contact_id is null or private.crm_can_read_contact(workspace_id, contact_id))
    and (opportunity_id is null or private.crm_can_read_opportunity(workspace_id, opportunity_id))
  );

-- Actualizar: camino C1, o el asignado (owner/employee/contractor, nunca viewer ni
-- agente). El trigger impide al asignado cambiar enlaces fuera de su alcance.
create policy task_update on public.task
  for update to authenticated
  using (
    private.crm_can_write(workspace_id, company_id)
    or (
      private.task_is_mine(workspace_id, assignee_membership_id)
      and public.has_role(workspace_id, '{owner,employee,contractor}')
      and not private.is_agent()
    )
  )
  with check (
    (
      private.crm_can_write(workspace_id, company_id)
      and (contact_id is null or private.crm_can_read_contact(workspace_id, contact_id))
      and (opportunity_id is null or private.crm_can_read_opportunity(workspace_id, opportunity_id))
    )
    or (
      private.task_is_mine(workspace_id, assignee_membership_id)
      and public.has_role(workspace_id, '{owner,employee,contractor}')
      and not private.is_agent()
    )
  );

create policy task_delete on public.task
  for delete to authenticated
  using (public.has_role(workspace_id, '{owner,employee}') and not private.is_agent());

-- ---------------------------------------------------------------------------
-- GRANT del Data API (mismo patrón que 20261128150000_grants_data_api.sql). anon nada.
-- ---------------------------------------------------------------------------

revoke all on public.task from anon;
grant select, insert, update, delete on public.task to authenticated, service_role;
revoke truncate, references, trigger, maintain on public.task from anon, authenticated;
