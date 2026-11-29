-- E1 — Piezas de contenido con estados y aprobación.
-- Se escriben, se aprueban, se planifican y se marcan publicadas a mano con su URL.
-- No hay conexión con redes sociales.
--   - Alcance igual que C1: company_id opcional (heredado de la oportunidad) y
--     private.crm_can_read/crm_can_write. Owner y employee: todo el espacio.
--     Contractor: crea y edita en su alcance. Viewer: lee su alcance. Agentes: solo leen.
--   - 'aprobado' solo con public.approve_content_piece (owner, o employee con
--     approval_delegation vigente de tipo 'content'). Nunca un agente ni el contractor.
--   - 'publicado' solo desde 'aprobado' y con published_url (http/https).
--   - Editar el cuerpo de una pieza aprobada la devuelve a 'revision'.

create type public.content_status as enum ('idea', 'borrador', 'revision', 'aprobado', 'publicado');

create table public.content_piece (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspace (id) on delete cascade,
  title text not null check (length(trim(title)) > 0 and length(title) <= 160),
  body text not null default '' check (length(body) <= 20000),
  channel text not null default 'linkedin'
    check (channel in ('linkedin', 'instagram', 'facebook', 'youtube', 'tiktok', 'newsletter', 'otro')),
  status public.content_status not null default 'idea',
  -- Momento planificado (UTC) y zona IANA en la que se eligió.
  planned_for timestamptz,
  timezone text not null default 'America/Guayaquil' check (length(timezone) between 1 and 64),
  company_id uuid,
  opportunity_id uuid,
  published_url text
    check (published_url is null or (published_url ~* '^https?://[^[:space:]]+$' and length(published_url) <= 2000)),
  published_at timestamptz,
  approved_by uuid references auth.users (id) on delete set null,
  approved_at timestamptz,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  -- Oportunidad NO ACTION, como en C1/C3b.
  foreign key (workspace_id, opportunity_id) references public.opportunity (workspace_id, id),
  foreign key (workspace_id, company_id)
    references public.company (workspace_id, id) on delete set null (company_id),
  -- Publicada exige URL.
  constraint content_piece_published_url check (status <> 'publicado' or published_url is not null),
  -- Aprobada o publicada exige fecha de aprobación, y al revés.
  constraint content_piece_approved check ((status in ('aprobado', 'publicado')) = (approved_at is not null))
);

create index content_piece_status_idx on public.content_piece (workspace_id, status);
create index content_piece_planned_idx on public.content_piece (workspace_id, planned_for);
create index content_piece_company_idx on public.content_piece (workspace_id, company_id);
create index content_piece_opportunity_idx on public.content_piece (workspace_id, opportunity_id);

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------

create trigger content_piece_set_updated_at
  before update on public.content_piece
  for each row execute function public.set_updated_at();

create trigger content_piece_stamp_created_by
  before insert or update on public.content_piece
  for each row execute function private.crm_stamp_created_by();

-- Empresa de una oportunidad (security definer: el trigger es invoker; la RLS de
-- INSERT/UPDATE ya exige que la oportunidad sea visible).
create function private.content_opportunity_company(ws uuid, opp uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select o.company_id from public.opportunity o where o.workspace_id = ws and o.id = opp;
$$;

revoke all on function private.content_opportunity_company(uuid, uuid) from public, anon;
grant execute on function private.content_opportunity_company(uuid, uuid) to authenticated, service_role;

-- Estados y aprobación. Desde el Data API (current_user authenticated o anon) no se
-- puede poner 'aprobado' ni tocar approved_by/approved_at: solo approve_content_piece
-- (security definer, corre como su dueño) o service role.
-- security invoker a propósito: current_user debe ser el rol de quien escribe.
create function private.content_piece_before_write()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_client boolean := current_user in ('authenticated', 'anon');
begin
  -- company_id: de la oportunidad cuando llega vacío.
  if new.company_id is null
     and new.opportunity_id is not null
     and (tg_op = 'INSERT' or new.opportunity_id is distinct from old.opportunity_id) then
    new.company_id := private.content_opportunity_company(new.workspace_id, new.opportunity_id);
  end if;

  if tg_op = 'INSERT' then
    if v_client then
      if new.status in ('aprobado', 'publicado') then
        raise exception 'Para aprobar usa approve_content_piece' using errcode = '42501';
      end if;
      new.approved_by := null;
      new.approved_at := null;
    end if;
    if new.status = 'publicado' then
      new.published_at := coalesce(new.published_at, now());
    else
      new.published_at := null;
    end if;
    return new;
  end if;

  if new.workspace_id is distinct from old.workspace_id then
    raise exception 'La pieza no cambia de espacio' using errcode = '42501';
  end if;

  -- Editar el cuerpo de una pieza aprobada la devuelve a revisión (gana sobre
  -- cualquier otro cambio de estado de la misma escritura).
  if old.status = 'aprobado' and new.body is distinct from old.body then
    new.status := 'revision';
  end if;

  if v_client then
    if new.status = 'aprobado' and old.status <> 'aprobado' then
      raise exception 'Para aprobar usa approve_content_piece' using errcode = '42501';
    end if;
    -- Nada se publica sin aprobación.
    if new.status = 'publicado' and old.status not in ('aprobado', 'publicado') then
      raise exception 'Solo se marca publicada una pieza aprobada' using errcode = '42501';
    end if;
    new.approved_by := old.approved_by;
    new.approved_at := old.approved_at;
  end if;

  -- Fuera de aprobado/publicado no queda aprobación vigente.
  if new.status not in ('aprobado', 'publicado') then
    new.approved_by := null;
    new.approved_at := null;
  end if;

  if new.status = 'publicado' then
    if old.status <> 'publicado' then
      new.published_at := now();
    else
      new.published_at := old.published_at;
    end if;
  else
    new.published_at := null;
  end if;

  return new;
end;
$$;

revoke all on function private.content_piece_before_write() from public, anon;
grant execute on function private.content_piece_before_write() to authenticated, service_role;

create trigger content_piece_before_write
  before insert or update on public.content_piece
  for each row execute function private.content_piece_before_write();

-- Auditoría como en C1/C3b: crm.content_piece.<insert|update|delete>.
create trigger content_piece_audit
  after insert or update or delete on public.content_piece
  for each row execute function private.crm_audit();

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table public.content_piece enable row level security;

-- Alcance C1 por empresa. Agente: solo con scope 'read'.
create policy content_piece_select on public.content_piece
  for select to authenticated
  using (
    private.crm_can_read(workspace_id, company_id)
    and private.agent_allows(workspace_id, 'read')
  );

-- Crear y editar: camino C1 (owner, employee y contractor en su alcance; nunca
-- viewer ni agente) y oportunidad visible.
create policy content_piece_insert on public.content_piece
  for insert to authenticated
  with check (
    private.crm_can_write(workspace_id, company_id)
    and (opportunity_id is null or private.crm_can_read_opportunity(workspace_id, opportunity_id))
  );

create policy content_piece_update on public.content_piece
  for update to authenticated
  using (private.crm_can_write(workspace_id, company_id))
  with check (
    private.crm_can_write(workspace_id, company_id)
    and (opportunity_id is null or private.crm_can_read_opportunity(workspace_id, opportunity_id))
  );

create policy content_piece_delete on public.content_piece
  for delete to authenticated
  using (public.has_role(workspace_id, '{owner,employee}') and not private.is_agent());

-- ---------------------------------------------------------------------------
-- GRANT del Data API (mismo patrón que 20261128150000_grants_data_api.sql). anon nada.
-- ---------------------------------------------------------------------------

revoke all on public.content_piece from anon;
grant select, insert, update, delete on public.content_piece to authenticated, service_role;
revoke truncate, references, trigger, maintain on public.content_piece from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Aprobar una pieza
-- ---------------------------------------------------------------------------

create function public.approve_content_piece(p_piece uuid)
returns public.content_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_ws uuid;
  v_status public.content_status;
  v_body text;
  v_member uuid;
  v_role public.member_role;
begin
  if v_uid is null then
    raise exception 'No autenticado' using errcode = '42501';
  end if;
  -- Aprobar exige una persona: un agente nunca aprueba.
  if private.is_agent() then
    raise exception 'Un agente no aprueba contenido' using errcode = '42501';
  end if;

  select p.workspace_id, p.status, p.body
    into v_ws, v_status, v_body
    from public.content_piece p
   where p.id = p_piece
     for update;

  if not found then
    raise exception 'Pieza no encontrada' using errcode = 'P0002';
  end if;

  select m.id, m.role
    into v_member, v_role
    from public.membership m
   where m.workspace_id = v_ws
     and m.user_id = v_uid
     and m.status = 'active';

  -- Mismo mensaje que "no existe" para no filtrar piezas de otros workspaces.
  if v_member is null then
    raise exception 'Pieza no encontrada' using errcode = 'P0002';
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
           and lower(d.proposal_type) = 'content'
           and d.revoked_at is null
           and d.valid_from <= now()
           and (d.valid_until is null or now() < d.valid_until)
      )
    )
  ) then
    raise exception 'Sin permiso para aprobar contenido' using errcode = '42501';
  end if;

  if v_status not in ('borrador', 'revision') then
    raise exception 'Solo se aprueba un borrador o una pieza en revisión' using errcode = '55000';
  end if;
  if length(trim(v_body)) = 0 then
    raise exception 'La pieza no tiene texto' using errcode = '55000';
  end if;

  update public.content_piece
     set status = 'aprobado',
         approved_by = v_uid,
         approved_at = now()
   where id = p_piece;

  insert into public.audit_event (
    workspace_id, actor_type, actor_user_id, membership_id, agent_grant_id,
    action, target_table, target_id, metadata
  ) values (
    v_ws, 'person', v_uid, v_member, null,
    'content.approve', 'content_piece', p_piece,
    jsonb_build_object('from', v_status)
  );

  return 'aprobado'::public.content_status;
end;
$$;

revoke all on function public.approve_content_piece(uuid) from public, anon;
grant execute on function public.approve_content_piece(uuid) to authenticated;
