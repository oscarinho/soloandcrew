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

-- C1: CRM. UUIDs fijos (forma 00000000-0000-0000-0000-000000000NNN):
--   contractor CRM   usuario …00a5 (crm-contractor@example.test), membresía …00c5
--                    (contractor aparte para no cambiar las concesiones del contractor de N4)
--   empresas         0201 (asignada como 'client' al contractor CRM y al viewer), 0202 (sin asignar)
--   contactos        0211 (de 0201), 0212 (de 0202), 0213 (sin empresa)
--   oportunidades    0221 (0201), 0222 (0202)
--   conversación     0231 (contacto 0211)
insert into auth.users (
  instance_id, id, aud, role, email, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
) values (
  '00000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000a5', 'authenticated', 'authenticated',
  'crm-contractor@example.test', now(),
  '{"provider":"email","providers":["email"]}', '{"full_name":"Freelancer CRM de prueba"}', now(), now(),
  '', '', '', ''
);

insert into public.membership (id, workspace_id, user_id, role, status) values
  ('00000000-0000-0000-0000-0000000000c5', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a5', 'contractor', 'active');

insert into public.profile (user_id, display_name, timezone) values
  ('00000000-0000-0000-0000-0000000000a5', 'Freelancer CRM de prueba', 'America/Guayaquil');

insert into public.company (id, workspace_id, name, website, created_by) values
  ('00000000-0000-0000-0000-000000000201', '00000000-0000-0000-0000-0000000000b1', 'Cliente Asignado S.A.', 'https://asignado.example.test', '00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-000000000202', '00000000-0000-0000-0000-0000000000b1', 'Cliente Reservado Cía.', null, '00000000-0000-0000-0000-0000000000a1');

insert into public.access_grant (workspace_id, membership_id, resource_type, resource_id, granted_by) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000c5', 'client', '00000000-0000-0000-0000-000000000201', '00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000c4', 'client', '00000000-0000-0000-0000-000000000201', '00000000-0000-0000-0000-0000000000a1');

insert into public.contact (id, workspace_id, company_id, full_name, email, source, created_by) values
  ('00000000-0000-0000-0000-000000000211', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000000201', 'Ana Asignada', 'ana@asignado.example.test', 'referido', '00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-000000000212', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000000202', 'Bruno Reservado', 'bruno@reservado.example.test', 'web', '00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-000000000213', '00000000-0000-0000-0000-0000000000b1', null, 'Carla Sin Empresa', null, 'evento', '00000000-0000-0000-0000-0000000000a1');

insert into public.opportunity (id, workspace_id, contact_id, company_id, title, stage, amount, currency, created_by) values
  ('00000000-0000-0000-0000-000000000221', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000000211', '00000000-0000-0000-0000-000000000201', 'Rediseño de marca', 'propuesta', 1500.00, 'USD', '00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-000000000222', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000000212', '00000000-0000-0000-0000-000000000202', 'Mantenimiento web', 'conversacion', null, null, '00000000-0000-0000-0000-0000000000a1');

insert into public.interaction (id, workspace_id, contact_id, opportunity_id, channel, summary, outcome, evidence_type, created_by) values
  ('00000000-0000-0000-0000-000000000231', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000000211', '00000000-0000-0000-0000-000000000221', 'videollamada', 'Revisamos el alcance del rediseño', 'Envía propuesta el lunes', 'observed', '00000000-0000-0000-0000-0000000000a1');

-- C3b: tareas. UUIDs fijos (forma 00000000-0000-0000-0000-000000000NNN). Fechas
-- relativas a current_date para que Hoy siempre tenga vencidas, de hoy y futuras.
--   0241  vencida (hace 2 días), contacto 0211 → empresa 0201
--   0242  de hoy, contacto 0212 → empresa 0202
--   0243  futura (en 3 días), contacto 0211 y oportunidad 0221 → empresa 0201
--   0244  asignada al contractor CRM (membresía …00c5), sin empresa, mañana
insert into public.task (id, workspace_id, title, status, due_on, contact_id, opportunity_id, assignee_membership_id, created_by) values
  ('00000000-0000-0000-0000-000000000241', '00000000-0000-0000-0000-0000000000b1', 'Llamar a Ana por la propuesta', 'pendiente', current_date - 2, '00000000-0000-0000-0000-000000000211', null, '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-000000000242', '00000000-0000-0000-0000-0000000000b1', 'Enviar presupuesto a Bruno', 'en_curso', current_date, '00000000-0000-0000-0000-000000000212', null, '00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-000000000243', '00000000-0000-0000-0000-0000000000b1', 'Revisar avance del rediseño', 'pendiente', current_date + 3, '00000000-0000-0000-0000-000000000211', '00000000-0000-0000-0000-000000000221', null, '00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-000000000244', '00000000-0000-0000-0000-0000000000b1', 'Preparar bocetos internos', 'pendiente', current_date + 1, null, null, '00000000-0000-0000-0000-0000000000c5', '00000000-0000-0000-0000-0000000000a1');

-- B1a: brand kit. UUID fijo (forma 00000000-0000-0000-0000-000000000NNN):
--   0301  versión 1 aprobada del workspace …00b1 (aprobada por el owner …00a1).
--         Sin borrador: las pruebas de B1a crean el suyo en un workspace aparte.
insert into public.brand_kit_version (
  id, workspace_id, version, status, colors, fonts, voice, voice_examples, avoid,
  created_by, approved_by, approved_at
) values (
  '00000000-0000-0000-0000-000000000301', '00000000-0000-0000-0000-0000000000b1', 1, 'aprobada',
  '[{"name":"Primario","hex":"#1F4E79"},{"name":"Acento","hex":"#F2A541"}]',
  '{"heading":"Georgia","body":"Inter"}',
  'Cercana y directa. Tuteamos y vamos al grano.',
  '{"Te cuento en dos líneas qué cambia.","Listo, ya está en tu bandeja."}',
  '{"jerga técnica","promesas que no podemos cumplir"}',
  '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a1', now()
);

-- E1: piezas de contenido. UUIDs fijos (forma 00000000-0000-0000-0000-000000000NNN).
-- planned_for relativo a now() para que siempre aparezcan en Calendario y Hoy.
--   0401  idea, sin fecha, sin empresa
--   0402  en revisión, empresa 0201 (la ve el contractor CRM …00c5 y el viewer), en 2 días
--   0403  aprobada por el owner …00a1, sin empresa, mañana
insert into public.content_piece (
  id, workspace_id, title, body, channel, status, planned_for, timezone, company_id,
  approved_by, approved_at, created_by
) values
  ('00000000-0000-0000-0000-000000000401', '00000000-0000-0000-0000-0000000000b1', 'Idea: lo que aprendimos este mes', '', 'linkedin', 'idea',
   null, 'America/Guayaquil', null, null, null, '00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-000000000402', '00000000-0000-0000-0000-0000000000b1', 'Caso: rediseño de marca', 'Te cuento en dos líneas qué cambió en la marca de nuestro cliente.', 'linkedin', 'revision',
   now() + interval '2 days', 'America/Guayaquil', '00000000-0000-0000-0000-000000000201', null, null, '00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-000000000403', '00000000-0000-0000-0000-0000000000b1', 'Anuncio: nuevo servicio', 'Listo, ya está disponible nuestro nuevo servicio de mantenimiento web.', 'instagram', 'aprobado',
   now() + interval '1 day', 'America/Guayaquil', null, '00000000-0000-0000-0000-0000000000a1', now(), '00000000-0000-0000-0000-0000000000a1');
