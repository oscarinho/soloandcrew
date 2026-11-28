-- U1 — Perfil editable (nombre visible y zona horaria).
-- Una fila por usuario de auth.users. No pertenece a un workspace: se ve desde
-- cualquier workspace donde ambas personas tengan membresía activa.

create table public.profile (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null
    constraint profile_display_name_len check (char_length(btrim(display_name)) between 1 and 80),
  timezone text not null default 'America/Guayaquil'
    constraint profile_timezone_len check (char_length(timezone) between 1 and 64),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger profile_set_updated_at
  before update on public.profile
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Helper: el usuario actual comparte con `target` al menos un workspace donde
-- ambos tienen membresía activa. Si la sesión es de un agente, ese workspace
-- además debe estar cubierto por su concesión con scope 'read'.
-- Incluye el caso target = auth.uid() (la fila propia). Si el usuario actual es
-- contractor o viewer en ese workspace, solo cuenta si target es el owner.
-- ---------------------------------------------------------------------------
create function private.shares_workspace_with(target uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.membership me
      join public.membership other
        on other.workspace_id = me.workspace_id
     where me.user_id = auth.uid()
       and me.status = 'active'
       and other.user_id = target
       and other.status = 'active'
       -- contractor y viewer no ven la lista de miembros (G4): solo su perfil y el del dueño.
       and (me.role in ('owner', 'employee') or other.role = 'owner' or other.user_id = me.user_id)
       and private.agent_allows(me.workspace_id, 'read')
  );
$$;

revoke all on function private.shares_workspace_with(uuid) from public, anon;
grant execute on function private.shares_workspace_with(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.profile enable row level security;

-- SELECT: la fila propia (persona) o la de alguien con quien comparte workspace activo.
create policy profile_select on public.profile
  for select to authenticated
  using (
    (user_id = (select auth.uid()) and not private.is_agent())
    or private.shares_workspace_with(user_id)
  );

-- INSERT/UPDATE: solo la fila propia y nunca desde un agente. Sin DELETE
-- (el perfil se borra en cascada con el usuario).
create policy profile_insert on public.profile
  for insert to authenticated
  with check (user_id = (select auth.uid()) and not private.is_agent());

create policy profile_update on public.profile
  for update to authenticated
  using (user_id = (select auth.uid()) and not private.is_agent())
  with check (user_id = (select auth.uid()) and not private.is_agent());

-- ---------------------------------------------------------------------------
-- GRANT explícitos (mismo criterio que 20261128150000_grants_data_api.sql).
-- anon nada.
-- ---------------------------------------------------------------------------
grant select, insert, update on public.profile to authenticated;
grant select, insert, update, delete on public.profile to service_role;

revoke truncate, references, trigger, maintain on public.profile from anon, authenticated;
