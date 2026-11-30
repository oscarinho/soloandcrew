-- N5c: membership solo por RPC.
-- Cierra el bypass del Data API: un owner ya no puede INSERT/UPDATE
-- membership (p. ej. promover a owner) eludiendo set_member_role.
-- Paridad con invitation en 20261130015619_equipo_invitaciones.sql.
-- SELECT y los GRANT de service_role se mantienen.
-- create_workspace / accept_invitation / set_member_role / revoke_member
-- son security definer y siguen escribiendo membership.

drop policy membership_insert on public.membership;
drop policy membership_update on public.membership;
revoke insert, update, delete on public.membership from authenticated;
