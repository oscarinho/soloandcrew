-- Grants explícitos del Data API para las tablas del Núcleo (N1).
-- Supabase ya no expone por defecto las tablas nuevas de `public`
-- (proyectos nuevos desde mayo 2026; todos los proyectos desde el 30 oct 2026).
-- Sin estos GRANT, PostgREST responde 42501 aunque exista una política RLS.
-- Los GRANT controlan si el rol puede tocar la tabla; la RLS controla qué filas.
-- anon no recibe nada: ninguna tabla del Núcleo es pública.

grant select, insert, update, delete on
  public.workspace,
  public.membership,
  public.invitation,
  public.access_grant,
  public.approval_delegation,
  public.agent_grant,
  public.change_proposal
to authenticated;

-- audit_event: el cliente solo lee (y solo lo que N1b permita). Nunca escribe.
grant select on public.audit_event to authenticated;

grant select, insert, update, delete on
  public.workspace,
  public.membership,
  public.invitation,
  public.access_grant,
  public.approval_delegation,
  public.agent_grant,
  public.change_proposal,
  public.audit_event
to service_role;
-- (UPDATE/DELETE/TRUNCATE sobre audit_event siguen bloqueados por trigger, también para service_role.)

-- Defensa en profundidad: los privilegios que el Data API no usa pero que el
-- default de Supabase deja a anon y authenticated (TRUNCATE, REFERENCES, TRIGGER, MAINTAIN).
revoke truncate, references, trigger, maintain on
  public.workspace,
  public.membership,
  public.invitation,
  public.access_grant,
  public.approval_delegation,
  public.agent_grant,
  public.change_proposal,
  public.audit_event
from anon, authenticated;
