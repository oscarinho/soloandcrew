-- Datos de prueba locales (N1). Solo para `supabase db reset`.
-- Un usuario activo por rol. Sin contraseñas: N2 usa Google y N4 firma sus propios JWT.
-- UUIDs fijos para que N4 pueda referirlos.
--
--   owner       00000000-0000-0000-0000-0000000000a1  owner@example.test
--   employee    00000000-0000-0000-0000-0000000000a2  employee@example.test
--   contractor  00000000-0000-0000-0000-0000000000a3  contractor@example.test
--   viewer      00000000-0000-0000-0000-0000000000a4  viewer@example.test
--
--   Proyecto asignado al contractor:   00000000-0000-0000-0000-0000000000f1
--   Proyecto sin asignar:              00000000-0000-0000-0000-0000000000f2

insert into auth.users (
  instance_id, id, aud, role, email, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
)
select
  '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email, now(),
  '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', u.full_name), now(), now(),
  '', '', '', ''
from (values
  ('00000000-0000-0000-0000-0000000000a1'::uuid, 'owner@example.test', 'Dueño de prueba'),
  ('00000000-0000-0000-0000-0000000000a2'::uuid, 'employee@example.test', 'Empleado de prueba'),
  ('00000000-0000-0000-0000-0000000000a3'::uuid, 'contractor@example.test', 'Freelancer de prueba'),
  ('00000000-0000-0000-0000-0000000000a4'::uuid, 'viewer@example.test', 'Lector de prueba')
) as u(id, email, full_name);

insert into public.workspace (id, name, created_by) values
  ('00000000-0000-0000-0000-0000000000b1', 'Solo & Crew (prueba)', '00000000-0000-0000-0000-0000000000a1');

insert into public.membership (id, workspace_id, user_id, role, status) values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1', 'owner', 'active'),
  ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a2', 'employee', 'active'),
  ('00000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a3', 'contractor', 'active'),
  ('00000000-0000-0000-0000-0000000000c4', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a4', 'viewer', 'active');

-- contractor: proyecto f1 asignado, f2 no. viewer: lectura sobre f1.
insert into public.access_grant (workspace_id, membership_id, resource_type, resource_id, granted_by) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000c3', 'project', '00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000c4', 'project', '00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000a1');

-- El empleado puede aprobar propuestas de tipo 'content'.
insert into public.approval_delegation (id, workspace_id, delegate_membership_id, proposal_type, granted_by) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000c2', 'content', '00000000-0000-0000-0000-0000000000a1');

-- Un agent_grant por miembro.
insert into public.agent_grant (id, workspace_id, on_behalf_of, name, scopes, created_by) values
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000c1', 'Agente del dueño', '{read,propose}', '00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000c2', 'Agente del empleado', '{read,propose}', '00000000-0000-0000-0000-0000000000a2'),
  ('00000000-0000-0000-0000-0000000000e3', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000c3', 'Agente del freelancer', '{read,propose}', '00000000-0000-0000-0000-0000000000a3'),
  ('00000000-0000-0000-0000-0000000000e4', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000c4', 'Agente del lector', '{read}', '00000000-0000-0000-0000-0000000000a4');

-- Propuestas pendientes: una dentro del alcance del contractor (f1), otra fuera (f2).
insert into public.change_proposal (id, workspace_id, proposal_type, resource_type, resource_id, payload, proposed_by, proposed_via_agent_grant) values
  ('00000000-0000-0000-0000-000000000101', '00000000-0000-0000-0000-0000000000b1', 'content', 'project', '00000000-0000-0000-0000-0000000000f1', '{"title":"Nuevo copy de portada"}', '00000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-0000000000e3'),
  ('00000000-0000-0000-0000-000000000102', '00000000-0000-0000-0000-0000000000b1', 'content', 'project', '00000000-0000-0000-0000-0000000000f2', '{"title":"Calendario de entregas"}', '00000000-0000-0000-0000-0000000000c2', null);

insert into public.audit_event (workspace_id, actor_type, actor_user_id, membership_id, agent_grant_id, action, target_table, target_id) values
  ('00000000-0000-0000-0000-0000000000b1', 'person', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c1', null, 'workspace.create', 'workspace', '00000000-0000-0000-0000-0000000000b1'),
  ('00000000-0000-0000-0000-0000000000b1', 'agent', '00000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-0000000000e3', 'change_proposal.create', 'change_proposal', '00000000-0000-0000-0000-000000000101'),
  ('00000000-0000-0000-0000-0000000000b1', 'person', '00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000c2', null, 'change_proposal.create', 'change_proposal', '00000000-0000-0000-0000-000000000102');

-- N3: propuesta con antes/después de un tipo SIN delegación ('pricing').
-- El dueño puede aprobarla; el empleado (delegado solo para 'content') no.
insert into public.change_proposal (id, workspace_id, proposal_type, resource_type, resource_id, payload, proposed_by) values
  ('00000000-0000-0000-0000-000000000103', '00000000-0000-0000-0000-0000000000b1', 'pricing', 'project', '00000000-0000-0000-0000-0000000000f1',
   '{"before":{"precio_hora":40,"moneda":"USD"},"after":{"precio_hora":45,"moneda":"USD"}}', '00000000-0000-0000-0000-0000000000c3');

insert into public.audit_event (workspace_id, actor_type, actor_user_id, membership_id, agent_grant_id, action, target_table, target_id) values
  ('00000000-0000-0000-0000-0000000000b1', 'person', '00000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-0000000000c3', null, 'change_proposal.create', 'change_proposal', '00000000-0000-0000-0000-000000000103');

-- U1: un perfil por usuario del seed (mismos UUIDs a1..a4 de arriba).
insert into public.profile (user_id, display_name, timezone) values
  ('00000000-0000-0000-0000-0000000000a1', 'Dueño de prueba', 'America/Guayaquil'),
  ('00000000-0000-0000-0000-0000000000a2', 'Empleado de prueba', 'America/Guayaquil'),
  ('00000000-0000-0000-0000-0000000000a3', 'Freelancer de prueba', 'America/Guayaquil'),
  ('00000000-0000-0000-0000-0000000000a4', 'Lector de prueba', 'America/Guayaquil');
