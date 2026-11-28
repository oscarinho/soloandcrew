-- N1b follow-up: el dueño puede decidir una propuesta que él mismo propuso.
-- G4: owner "Aprobar o rechazar = sí". La restricción de "quien propone no decide"
-- se mantiene para employee, contractor y viewer.
-- No edita la migración 20261128160000_rls_por_rol.sql (ya en el PR / a punto de fusionarse).
-- GRANT EXECUTE se conserva: misma firma, CREATE OR REPLACE.

create or replace function public.decide_change_proposal(p_proposal uuid, p_approve boolean)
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

  -- G4: el dueño aprueba todo, también lo que él mismo propuso.
  -- Empleado, contractor o viewer no pueden decidir una propuesta propia.
  if v_member = v_proposed_by and v_role <> 'owner' then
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
