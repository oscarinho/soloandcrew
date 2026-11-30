-- N5 — Equipo: invitar por enlace, aceptar, cambiar roles y quitar acceso.
-- Todo por funciones security definer (search_path vacío, sin agentes,
-- EXECUTE solo a authenticated). La tabla invitation deja de escribirse directo.
-- El último owner activo ya lo protege private.protect_last_owner()
-- (trigger membership_protect_last_owner, before update of role, status,
-- workspace_id or delete): cubre también los updates directos por el Data API.

-- ---------------------------------------------------------------------------
-- invitation: solo por funciones (revisión A2)
-- ---------------------------------------------------------------------------
drop policy invitation_insert on public.invitation;
drop policy invitation_update on public.invitation;
revoke insert, update, delete on public.invitation from authenticated;
-- invitation_select (owner, sin agentes) se mantiene.

-- ---------------------------------------------------------------------------
-- Helper: membresía activa de owner del usuario actual (persona) en ws.
-- ---------------------------------------------------------------------------
create function private.owner_membership(ws uuid)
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
     and m.status = 'active'
     and m.role = 'owner'
     and not private.is_agent();
$$;

revoke all on function private.owner_membership(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- create_invitation: devuelve el token en claro una sola vez.
-- ---------------------------------------------------------------------------
create function public.create_invitation(p_workspace uuid, p_email text, p_role public.member_role)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_actor uuid;
  v_email text := lower(trim(coalesce(p_email, '')));
  v_token text;
  v_inv uuid;
  v_expires timestamptz := now() + interval '7 days';
begin
  if v_uid is null or private.is_agent() then
    raise exception 'Solo una persona con sesión puede invitar' using errcode = '42501';
  end if;

  v_actor := private.owner_membership(p_workspace);
  if v_actor is null then
    raise exception 'Solo el dueño puede invitar' using errcode = '42501';
  end if;

  if p_role is null or p_role = 'owner' then
    raise exception 'Rol no permitido para invitar' using errcode = '22023';
  end if;
  if char_length(v_email) > 254
     or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'Correo no válido' using errcode = '22023';
  end if;

  -- Vencidas del espacio: se marcan aquí (no hay cron).
  update public.invitation
     set status = 'expired'
   where workspace_id = p_workspace
     and status = 'pending'
     and expires_at <= now();

  -- Una sola pendiente por correo: la anterior se anula.
  update public.invitation
     set status = 'revoked'
   where workspace_id = p_workspace
     and email = v_email
     and status = 'pending';

  v_token := 'inv_' || encode(extensions.gen_random_bytes(32), 'hex');

  insert into public.invitation (workspace_id, email, role, token_hash, status, invited_by, expires_at)
  values (
    p_workspace, v_email, p_role,
    encode(extensions.digest(v_token, 'sha256'), 'hex'),
    'pending', v_uid, v_expires
  )
  returning id into v_inv;

  insert into public.audit_event (
    workspace_id, actor_type, actor_user_id, membership_id, agent_grant_id,
    action, target_table, target_id, metadata
  ) values (
    p_workspace, 'person', v_uid, v_actor, null,
    'invitation.create', 'invitation', v_inv,
    jsonb_build_object('email', v_email, 'role', p_role, 'expires_at', v_expires)
  );

  -- Se devuelve una sola vez; no se puede recuperar después.
  return v_token;
end;
$$;

revoke all on function public.create_invitation(uuid, text, public.member_role) from public, anon;
grant execute on function public.create_invitation(uuid, text, public.member_role) to authenticated;

-- ---------------------------------------------------------------------------
-- accept_invitation: un solo uso; el rol sale de la invitación.
-- Errores: invitation_invalid (SCI01), invitation_expired (SCI02),
-- invitation_email_mismatch (SCI03).
-- ---------------------------------------------------------------------------
create function public.accept_invitation(p_token text)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_inv public.invitation%rowtype;
  v_member public.membership%rowtype;
  v_member_id uuid;
begin
  if v_uid is null or private.is_agent() then
    raise exception 'invitation_invalid' using errcode = 'SCI01';
  end if;
  if p_token is null or p_token !~ '^inv_[0-9a-f]{64}$' then
    raise exception 'invitation_invalid' using errcode = 'SCI01';
  end if;

  -- for update: dos aceptaciones simultáneas se serializan; la segunda ve 'accepted'.
  select * into v_inv
    from public.invitation i
   where i.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
   for update;

  if not found or v_inv.status in ('accepted', 'revoked') then
    raise exception 'invitation_invalid' using errcode = 'SCI01';
  end if;
  -- El estado 'expired' lo fija create_invitation; un raise aquí desharía la marca.
  if v_inv.status = 'expired' or v_inv.expires_at <= now() then
    raise exception 'invitation_expired' using errcode = 'SCI02';
  end if;
  if v_email = '' or v_email <> v_inv.email then
    raise exception 'invitation_email_mismatch' using errcode = 'SCI03';
  end if;

  select * into v_member
    from public.membership m
   where m.workspace_id = v_inv.workspace_id
     and m.user_id = v_uid
   for update;

  if found then
    -- No sirve para cambiar de rol a quien ya está activo.
    if v_member.status = 'active' then
      raise exception 'invitation_invalid' using errcode = 'SCI01';
    end if;
    update public.membership
       set role = v_inv.role, status = 'active'
     where id = v_member.id;
    v_member_id := v_member.id;
  else
    insert into public.membership (workspace_id, user_id, role, status)
    values (v_inv.workspace_id, v_uid, v_inv.role, 'active')
    returning id into v_member_id;
  end if;

  update public.invitation
     set status = 'accepted', accepted_at = now()
   where id = v_inv.id;

  insert into public.audit_event (
    workspace_id, actor_type, actor_user_id, membership_id, agent_grant_id,
    action, target_table, target_id, metadata
  ) values (
    v_inv.workspace_id, 'person', v_uid, v_member_id, null,
    'invitation.accept', 'invitation', v_inv.id,
    jsonb_build_object('role', v_inv.role)
  );

  return v_inv.workspace_id;
end;
$$;

revoke all on function public.accept_invitation(text) from public, anon;
grant execute on function public.accept_invitation(text) to authenticated;

-- ---------------------------------------------------------------------------
-- revoke_invitation
-- ---------------------------------------------------------------------------
create function public.revoke_invitation(p_invitation uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_inv public.invitation%rowtype;
  v_actor uuid;
begin
  select * into v_inv from public.invitation i where i.id = p_invitation for update;
  if not found then
    raise exception 'Invitación no encontrada' using errcode = '42501';
  end if;

  v_actor := private.owner_membership(v_inv.workspace_id);
  if v_uid is null or v_actor is null then
    raise exception 'Invitación no encontrada' using errcode = '42501';
  end if;
  if v_inv.status <> 'pending' then
    raise exception 'La invitación ya no está pendiente' using errcode = '22023';
  end if;

  update public.invitation set status = 'revoked' where id = v_inv.id;

  insert into public.audit_event (
    workspace_id, actor_type, actor_user_id, membership_id, agent_grant_id,
    action, target_table, target_id, metadata
  ) values (
    v_inv.workspace_id, 'person', v_uid, v_actor, null,
    'invitation.revoke', 'invitation', v_inv.id,
    jsonb_build_object('email', v_inv.email, 'role', v_inv.role)
  );
end;
$$;

revoke all on function public.revoke_invitation(uuid) from public, anon;
grant execute on function public.revoke_invitation(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- set_member_role: no promueve a owner (transferir propiedad queda fuera).
-- ---------------------------------------------------------------------------
create function public.set_member_role(p_membership uuid, p_role public.member_role)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_target public.membership%rowtype;
  v_actor uuid;
begin
  select * into v_target from public.membership m where m.id = p_membership for update;
  if not found then
    raise exception 'Miembro no encontrado' using errcode = '42501';
  end if;

  v_actor := private.owner_membership(v_target.workspace_id);
  if v_uid is null or v_actor is null then
    raise exception 'Miembro no encontrado' using errcode = '42501';
  end if;
  if p_role is null or p_role = 'owner' then
    raise exception 'Rol no permitido' using errcode = '22023';
  end if;
  if v_target.status <> 'active' then
    raise exception 'Solo se cambia el rol de miembros activos' using errcode = '22023';
  end if;
  if v_target.role = p_role then
    return;
  end if;
  if v_target.role = 'owner' and not exists (
    select 1 from public.membership m
     where m.workspace_id = v_target.workspace_id
       and m.id <> v_target.id
       and m.role = 'owner'
       and m.status = 'active'
  ) then
    raise exception 'last_owner' using errcode = 'SCI04';
  end if;

  update public.membership set role = p_role where id = v_target.id;

  insert into public.audit_event (
    workspace_id, actor_type, actor_user_id, membership_id, agent_grant_id,
    action, target_table, target_id, metadata
  ) values (
    v_target.workspace_id, 'person', v_uid, v_actor, null,
    'membership.role_change', 'membership', v_target.id,
    jsonb_build_object('from', v_target.role, 'to', p_role)
  );
end;
$$;

revoke all on function public.set_member_role(uuid, public.member_role) from public, anon;
grant execute on function public.set_member_role(uuid, public.member_role) to authenticated;

-- ---------------------------------------------------------------------------
-- revoke_member: status 'revoked'; el trigger existente revoca sus agent_grant.
-- ---------------------------------------------------------------------------
create function public.revoke_member(p_membership uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_target public.membership%rowtype;
  v_actor uuid;
begin
  select * into v_target from public.membership m where m.id = p_membership for update;
  if not found then
    raise exception 'Miembro no encontrado' using errcode = '42501';
  end if;

  v_actor := private.owner_membership(v_target.workspace_id);
  if v_uid is null or v_actor is null then
    raise exception 'Miembro no encontrado' using errcode = '42501';
  end if;
  if v_target.status = 'revoked' then
    return;
  end if;
  if v_target.role = 'owner' and not exists (
    select 1 from public.membership m
     where m.workspace_id = v_target.workspace_id
       and m.id <> v_target.id
       and m.role = 'owner'
       and m.status = 'active'
  ) then
    raise exception 'last_owner' using errcode = 'SCI04';
  end if;

  update public.membership set status = 'revoked' where id = v_target.id;

  insert into public.audit_event (
    workspace_id, actor_type, actor_user_id, membership_id, agent_grant_id,
    action, target_table, target_id, metadata
  ) values (
    v_target.workspace_id, 'person', v_uid, v_actor, null,
    'membership.revoke', 'membership', v_target.id,
    jsonb_build_object('role', v_target.role)
  );
end;
$$;

revoke all on function public.revoke_member(uuid) from public, anon;
grant execute on function public.revoke_member(uuid) to authenticated;
