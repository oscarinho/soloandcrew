-- N1b — RLS por rol
-- Políticas de todas las tablas del Núcleo según docs/specs/G4-matriz-permisos.md,
-- identidad de agente por claim del JWT, create_workspace, decide_change_proposal
-- y protección del último owner activo.
--
-- Identidad del agente: claim `agent_grant_id` (uuid) en el JWT. El JWT sigue
-- llevando el `sub` del miembro (on_behalf_of). Si el claim existe, los permisos
-- efectivos = intersección de los del miembro y de la concesión:
--   - el agent_grant debe existir, ser del mismo workspace y del mismo miembro
--     (user_id = auth.uid(), membresía activa), no revocado ni vencido;
--   - la acción exige su scope: 'read' (SELECT), 'propose' (INSERT de
--     change_proposal), 'approve' (decide_change_proposal).
--   - un agente nunca administra: workspace, membership, invitation, access_grant,
--     approval_delegation y agent_grant (escritura) quedan fuera aunque el miembro
--     sea owner. Tampoco decide cobros ni pagos ('charge', 'payment').
-- Un claim mal formado se trata como concesión inexistente: no ve nada.

-- ---------------------------------------------------------------------------
-- Esquema privado para helpers (no lo expone el Data API).
-- ---------------------------------------------------------------------------

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated, service_role;

-- agent_grant_id del JWT; null si la sesión es de una persona.
create function private.current_agent_grant_id()
returns uuid
language sql
stable
set search_path = ''
as $$
  select case
    when coalesce(auth.jwt() ->> 'agent_grant_id', '') = '' then null
    when (auth.jwt() ->> 'agent_grant_id')
         ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then (auth.jwt() ->> 'agent_grant_id')::uuid
    -- Claim presente pero inválido: uuid nulo, que no coincide con ninguna concesión.
    else '00000000-0000-0000-0000-000000000000'::uuid
  end;
$$;

create function private.is_agent()
returns boolean
language sql
stable
set search_path = ''
as $$
  select private.current_agent_grant_id() is not null;
$$;

-- true si la sesión es de una persona; si es de un agente, exige concesión vigente
-- en ese workspace, del mismo miembro activo y (si scope no es null) con ese scope.
create function private.agent_allows(ws uuid, scope text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when private.current_agent_grant_id() is null then true
    else exists (
      select 1
        from public.agent_grant g
        join public.membership m
          on m.id = g.on_behalf_of
         and m.workspace_id = g.workspace_id
       where g.id = private.current_agent_grant_id()
         and g.workspace_id = ws
         and g.revoked_at is null
         and (g.expires_at is null or g.expires_at > now())
         and m.user_id = auth.uid()
         and m.status = 'active'
         and (scope is null or scope = any (g.scopes))
    )
  end;
$$;

-- La membresía indicada es del usuario actual y está activa.
create function private.is_own_membership(mid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.membership m
     where m.id = mid
       and m.user_id = auth.uid()
       and m.status = 'active'
  );
$$;

-- id de la membresía activa del usuario actual en ese workspace.
create function private.my_membership_id(ws uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.id
    from public.membership m
   where m.workspace_id = ws
     and m.user_id = auth.uid()
     and m.status = 'active';
$$;

revoke all on function private.current_agent_grant_id() from public, anon;
revoke all on function private.is_agent() from public, anon;
revoke all on function private.agent_allows(uuid, text) from public, anon;
revoke all on function private.is_own_membership(uuid) from public, anon;
revoke all on function private.my_membership_id(uuid) from public, anon;
grant execute on function private.current_agent_grant_id() to authenticated;
grant execute on function private.is_agent() to authenticated;
grant execute on function private.agent_allows(uuid, text) to authenticated;
grant execute on function private.is_own_membership(uuid) to authenticated;
grant execute on function private.my_membership_id(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Funciones comunes: misma firma, ahora respetan la sesión de agente
-- (concesión revocada o vencida => false). Los GRANT existentes se conservan.
-- ---------------------------------------------------------------------------

create or replace function public.is_member(ws uuid)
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
  )
  and private.agent_allows(ws, null);
$$;

create or replace function public.has_role(ws uuid, roles public.member_role[])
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
  )
  and private.agent_allows(ws, null);
$$;

create or replace function public.can_access(ws uuid, rtype public.resource_type, rid uuid)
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
  )
  and private.agent_allows(ws, null);
$$;

-- ---------------------------------------------------------------------------
-- proposal_type siempre en minúsculas.
-- ---------------------------------------------------------------------------

alter table public.change_proposal
  add constraint change_proposal_type_lowercase check (proposal_type = lower(proposal_type));
alter table public.approval_delegation
  add constraint approval_delegation_type_lowercase check (proposal_type = lower(proposal_type));

-- ---------------------------------------------------------------------------
-- Último owner activo: no se puede degradar, revocar, mover ni borrar.
-- (Si se borra el workspace entero, la cascada sí pasa.)
-- ---------------------------------------------------------------------------

create function private.protect_last_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.role <> 'owner' or old.status <> 'active' then
    return coalesce(new, old);
  end if;

  if tg_op = 'UPDATE'
     and new.role = 'owner'
     and new.status = 'active'
     and new.workspace_id = old.workspace_id then
    return new;
  end if;

  -- Serializa cambios de owners por workspace. Si el workspace ya no existe
  -- (borrado en cascada), no hay nada que proteger.
  perform 1 from public.workspace w where w.id = old.workspace_id for update;
  if not found then
    return coalesce(new, old);
  end if;

  if not exists (
    select 1
      from public.membership m
     where m.workspace_id = old.workspace_id
       and m.id <> old.id
       and m.role = 'owner'
       and m.status = 'active'
  ) then
    raise exception 'No se puede quitar al último owner activo del workspace'
      using errcode = 'P0001';
  end if;

  return coalesce(new, old);
end;
$$;

revoke all on function private.protect_last_owner() from public, anon, authenticated;

create trigger membership_protect_last_owner
  before update of role, status, workspace_id or delete on public.membership
  for each row execute function private.protect_last_owner();

-- ---------------------------------------------------------------------------
-- Políticas. Toda política exige además el scope del agente si la sesión es de agente.
-- ---------------------------------------------------------------------------

-- workspace -----------------------------------------------------------------
create policy workspace_select on public.workspace
  for select to authenticated
  using (public.is_member(id) and private.agent_allows(id, 'read'));

create policy workspace_update on public.workspace
  for update to authenticated
  using (public.has_role(id, '{owner}') and not private.is_agent())
  with check (public.has_role(id, '{owner}') and not private.is_agent());

create policy workspace_delete on public.workspace
  for delete to authenticated
  using (public.has_role(id, '{owner}') and not private.is_agent());
-- INSERT: solo vía public.create_workspace().

-- membership ----------------------------------------------------------------
create policy membership_select on public.membership
  for select to authenticated
  using (
    public.has_role(workspace_id, '{owner,employee}')
    and private.agent_allows(workspace_id, 'read')
  );

create policy membership_insert on public.membership
  for insert to authenticated
  with check (public.has_role(workspace_id, '{owner}') and not private.is_agent());

create policy membership_update on public.membership
  for update to authenticated
  using (public.has_role(workspace_id, '{owner}') and not private.is_agent())
  with check (public.has_role(workspace_id, '{owner}') and not private.is_agent());
-- DELETE: sin política. Quitar acceso = status 'revoked'.

-- invitation ----------------------------------------------------------------
create policy invitation_select on public.invitation
  for select to authenticated
  using (public.has_role(workspace_id, '{owner}') and not private.is_agent());

create policy invitation_insert on public.invitation
  for insert to authenticated
  with check (
    public.has_role(workspace_id, '{owner}')
    and not private.is_agent()
    and invited_by = auth.uid()
    and status = 'pending'
  );

-- Anular: el owner cambia el estado. Aceptar queda fuera (flujo de N2).
create policy invitation_update on public.invitation
  for update to authenticated
  using (public.has_role(workspace_id, '{owner}') and not private.is_agent())
  with check (public.has_role(workspace_id, '{owner}') and not private.is_agent());

-- access_grant --------------------------------------------------------------
create policy access_grant_select on public.access_grant
  for select to authenticated
  using (
    (
      public.has_role(workspace_id, '{owner,employee}')
      or (
        public.has_role(workspace_id, '{contractor,viewer}')
        and private.is_own_membership(membership_id)
      )
    )
    and private.agent_allows(workspace_id, 'read')
  );

create policy access_grant_insert on public.access_grant
  for insert to authenticated
  with check (
    public.has_role(workspace_id, '{owner}')
    and not private.is_agent()
    and granted_by = auth.uid()
  );

create policy access_grant_update on public.access_grant
  for update to authenticated
  using (public.has_role(workspace_id, '{owner}') and not private.is_agent())
  with check (public.has_role(workspace_id, '{owner}') and not private.is_agent());

create policy access_grant_delete on public.access_grant
  for delete to authenticated
  using (public.has_role(workspace_id, '{owner}') and not private.is_agent());

-- approval_delegation -------------------------------------------------------
create policy approval_delegation_select on public.approval_delegation
  for select to authenticated
  using (
    (
      public.has_role(workspace_id, '{owner}')
      or (
        public.has_role(workspace_id, '{employee}')
        and private.is_own_membership(delegate_membership_id)
      )
    )
    and private.agent_allows(workspace_id, 'read')
  );

create policy approval_delegation_insert on public.approval_delegation
  for insert to authenticated
  with check (
    public.has_role(workspace_id, '{owner}')
    and not private.is_agent()
    and granted_by = auth.uid()
  );

create policy approval_delegation_update on public.approval_delegation
  for update to authenticated
  using (public.has_role(workspace_id, '{owner}') and not private.is_agent())
  with check (public.has_role(workspace_id, '{owner}') and not private.is_agent());

create policy approval_delegation_delete on public.approval_delegation
  for delete to authenticated
  using (public.has_role(workspace_id, '{owner}') and not private.is_agent());

-- agent_grant ---------------------------------------------------------------
create policy agent_grant_select on public.agent_grant
  for select to authenticated
  using (
    (
      public.has_role(workspace_id, '{owner}')
      or private.is_own_membership(on_behalf_of)
    )
    and private.agent_allows(workspace_id, 'read')
  );

-- El owner crea para cualquier miembro; cada miembro, para sí mismo. Nunca un agente.
create policy agent_grant_insert on public.agent_grant
  for insert to authenticated
  with check (
    public.is_member(workspace_id)
    and not private.is_agent()
    and created_by = auth.uid()
    and revoked_at is null
    and (
      public.has_role(workspace_id, '{owner}')
      or private.is_own_membership(on_behalf_of)
    )
  );

-- Revocar: solo se puede escribir revoked_at (GRANT por columna abajo) y no se puede des-revocar.
create policy agent_grant_revoke on public.agent_grant
  for update to authenticated
  using (
    not private.is_agent()
    and (
      public.has_role(workspace_id, '{owner}')
      or private.is_own_membership(on_behalf_of)
    )
  )
  with check (
    revoked_at is not null
    and not private.is_agent()
    and (
      public.has_role(workspace_id, '{owner}')
      or private.is_own_membership(on_behalf_of)
    )
  );
-- DELETE: sin política (se conserva para auditoría).

revoke update on public.agent_grant from authenticated;
grant update (revoked_at) on public.agent_grant to authenticated;

-- change_proposal -----------------------------------------------------------
create policy change_proposal_select on public.change_proposal
  for select to authenticated
  using (
    public.can_access(workspace_id, resource_type, resource_id)
    and private.agent_allows(workspace_id, 'read')
  );

create policy change_proposal_insert on public.change_proposal
  for insert to authenticated
  with check (
    public.has_role(workspace_id, '{owner,employee,contractor}')
    and public.can_access(workspace_id, resource_type, resource_id)
    and private.agent_allows(workspace_id, 'propose')
    and status = 'pending'
    and decided_by is null
    and decided_at is null
    and proposed_by = private.my_membership_id(workspace_id)
    and proposed_via_agent_grant is not distinct from private.current_agent_grant_id()
  );
-- UPDATE/DELETE: sin política. Decidir solo vía public.decide_change_proposal().

-- audit_event ---------------------------------------------------------------
create policy audit_event_select on public.audit_event
  for select to authenticated
  using (
    (
      public.has_role(workspace_id, '{owner,employee}')
      or (
        public.has_role(workspace_id, '{contractor}')
        and private.is_own_membership(membership_id)
      )
    )
    and private.agent_allows(workspace_id, 'read')
  );
-- INSERT/UPDATE/DELETE: nunca desde el cliente (sin GRANT y con trigger de inmutabilidad).

-- ---------------------------------------------------------------------------
-- RPC: crear workspace (workspace + membership owner activa + audit_event).
-- ---------------------------------------------------------------------------

create function public.create_workspace(p_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_ws uuid;
  v_member uuid;
begin
  if v_uid is null then
    raise exception 'No autenticado' using errcode = '42501';
  end if;
  if private.is_agent() then
    raise exception 'Un agente no puede crear workspaces' using errcode = '42501';
  end if;
  if p_name is null or length(trim(p_name)) = 0 then
    raise exception 'El nombre es obligatorio' using errcode = '22023';
  end if;

  insert into public.workspace (name, created_by)
  values (trim(p_name), v_uid)
  returning id into v_ws;

  insert into public.membership (workspace_id, user_id, role, status)
  values (v_ws, v_uid, 'owner', 'active')
  returning id into v_member;

  insert into public.audit_event (
    workspace_id, actor_type, actor_user_id, membership_id, agent_grant_id,
    action, target_table, target_id
  ) values (
    v_ws, 'person', v_uid, v_member, null,
    'workspace.create', 'workspace', v_ws
  );

  return v_ws;
end;
$$;

revoke all on function public.create_workspace(text) from public, anon;
grant execute on function public.create_workspace(text) to authenticated;

-- ---------------------------------------------------------------------------
-- RPC: aprobar o rechazar una change_proposal.
-- owner, o employee con approval_delegation vigente para ese proposal_type.
-- Quien propuso no decide. Un agente necesita scope 'approve' y nunca decide
-- cobros ni pagos.
-- ---------------------------------------------------------------------------

create function public.decide_change_proposal(p_proposal uuid, p_approve boolean)
returns public.proposal_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_agent uuid := private.current_agent_grant_id();
  v_ws uuid;
  v_type text;
  v_status public.proposal_status;
  v_proposed_by uuid;
  v_member uuid;
  v_role public.member_role;
  v_new public.proposal_status;
  v_actor public.actor_type;
begin
  if v_uid is null then
    raise exception 'No autenticado' using errcode = '42501';
  end if;
  if p_approve is null then
    raise exception 'p_approve es obligatorio' using errcode = '22023';
  end if;

  select p.workspace_id, lower(p.proposal_type), p.status, p.proposed_by
    into v_ws, v_type, v_status, v_proposed_by
    from public.change_proposal p
   where p.id = p_proposal
     for update;

  if not found then
    raise exception 'Propuesta no encontrada' using errcode = 'P0002';
  end if;

  select m.id, m.role
    into v_member, v_role
    from public.membership m
   where m.workspace_id = v_ws
     and m.user_id = v_uid
     and m.status = 'active';

  -- Mismo mensaje que "no existe" para no filtrar propuestas de otros workspaces.
  if v_member is null then
    raise exception 'Propuesta no encontrada' using errcode = 'P0002';
  end if;

  if v_agent is not null then
    if not private.agent_allows(v_ws, 'approve') then
      raise exception 'La concesión del agente no permite aprobar' using errcode = '42501';
    end if;
    if v_type in ('charge', 'payment') then
      raise exception 'Cobros y pagos no se delegan a agentes' using errcode = '42501';
    end if;
  end if;

  if v_status <> 'pending' then
    raise exception 'La propuesta ya fue decidida' using errcode = '55000';
  end if;

  if v_member = v_proposed_by then
    raise exception 'Quien propone no puede decidir su propia propuesta' using errcode = '42501';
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
           and lower(d.proposal_type) = v_type
           and d.revoked_at is null
           and d.valid_from <= now()
           and (d.valid_until is null or now() < d.valid_until)
      )
    )
  ) then
    raise exception 'Sin permiso para decidir este tipo de propuesta' using errcode = '42501';
  end if;

  if p_approve then
    v_new := 'approved'::public.proposal_status;
  else
    v_new := 'rejected'::public.proposal_status;
  end if;

  if v_agent is null then
    v_actor := 'person'::public.actor_type;
  else
    v_actor := 'agent'::public.actor_type;
  end if;

  update public.change_proposal
     set status = v_new,
         decided_by = v_member,
         decided_at = now()
   where id = p_proposal;

  insert into public.audit_event (
    workspace_id, actor_type, actor_user_id, membership_id, agent_grant_id,
    action, target_table, target_id, metadata
  ) values (
    v_ws, v_actor, v_uid, v_member, v_agent,
    'change_proposal.' || case when p_approve then 'approve' else 'reject' end,
    'change_proposal', p_proposal,
    jsonb_build_object('proposal_type', v_type)
  );

  return v_new;
end;
$$;

revoke all on function public.decide_change_proposal(uuid, boolean) from public, anon;
grant execute on function public.decide_change_proposal(uuid, boolean) to authenticated;
