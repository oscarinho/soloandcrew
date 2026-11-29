-- P1 — Páginas: notas y documentos del negocio (oferta, reunión, caso) con
-- búsqueda y etiquetas, enlazables a una empresa.
--   - Alcance igual que C1: company_id opcional y private.crm_can_read/crm_can_write.
--     Owner y employee: todo el espacio. Contractor: crea y edita páginas de su
--     empresa asignada. Viewer: lee su alcance. Agentes: solo leen (scope 'read').
--   - tags se normalizan en la base de datos: minúsculas, sin espacios sobrantes,
--     sin vacíos ni repetidas (máximo 20, de hasta 40 caracteres cada una).
--   - Archivar = archived_at con fecha; no se borra nada desde la UI.

create table public.page (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspace (id) on delete cascade,
  title text not null check (length(trim(title)) > 0 and length(title) <= 160),
  body_md text not null default '' check (length(body_md) <= 100000),
  tags text[] not null default '{}',
  company_id uuid,
  archived_at timestamptz,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  foreign key (workspace_id, company_id)
    references public.company (workspace_id, id) on delete set null (company_id),
  constraint page_tags_max check (cardinality(tags) <= 20)
);

create index page_tags_idx on public.page using gin (tags);
create index page_company_idx on public.page (workspace_id, company_id);
create index page_updated_idx on public.page (workspace_id, updated_at desc);

-- ---------------------------------------------------------------------------
-- Etiquetas normalizadas (misma regla que normalizeTags en lib/pages/validation.ts).
-- ---------------------------------------------------------------------------

create function private.page_normalize_tags(raw text[])
returns text[]
language sql
immutable
set search_path = ''
as $$
  select coalesce(array_agg(s.tag order by s.first_ord), '{}'::text[])
    from (
      select lower(btrim(regexp_replace(u.tag, '\s+', ' ', 'g'))) as tag, min(u.ord) as first_ord
        from unnest(coalesce(raw, '{}'::text[])) with ordinality as u(tag, ord)
       where u.tag is not null
         and btrim(regexp_replace(u.tag, '\s+', ' ', 'g')) <> ''
       group by 1
    ) s;
$$;

revoke all on function private.page_normalize_tags(text[]) from public, anon;
grant execute on function private.page_normalize_tags(text[]) to authenticated, service_role;

-- security invoker: solo normaliza y valida la fila que se escribe.
create function private.page_before_write()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.workspace_id is distinct from old.workspace_id then
    raise exception 'La página no cambia de espacio' using errcode = '42501';
  end if;

  new.tags := private.page_normalize_tags(new.tags);
  if cardinality(new.tags) > 20 then
    raise exception 'Máximo 20 etiquetas' using errcode = '22023';
  end if;
  if exists (select 1 from unnest(new.tags) as t(tag) where length(t.tag) > 40) then
    raise exception 'Cada etiqueta admite hasta 40 caracteres' using errcode = '22023';
  end if;

  return new;
end;
$$;

revoke all on function private.page_before_write() from public, anon;
grant execute on function private.page_before_write() to authenticated, service_role;

create trigger page_before_write
  before insert or update on public.page
  for each row execute function private.page_before_write();

create trigger page_set_updated_at
  before update on public.page
  for each row execute function public.set_updated_at();

create trigger page_stamp_created_by
  before insert or update on public.page
  for each row execute function private.crm_stamp_created_by();

-- Auditoría como en C1/E1: crm.page.<insert|update|delete>.
create trigger page_audit
  after insert or update or delete on public.page
  for each row execute function private.crm_audit();

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table public.page enable row level security;

create policy page_select on public.page
  for select to authenticated
  using (
    private.crm_can_read(workspace_id, company_id)
    and private.agent_allows(workspace_id, 'read')
  );

-- Crear y editar: camino C1 (owner, employee y contractor en su alcance; nunca
-- viewer ni agente).
create policy page_insert on public.page
  for insert to authenticated
  with check (private.crm_can_write(workspace_id, company_id));

create policy page_update on public.page
  for update to authenticated
  using (private.crm_can_write(workspace_id, company_id))
  with check (private.crm_can_write(workspace_id, company_id));

create policy page_delete on public.page
  for delete to authenticated
  using (public.has_role(workspace_id, '{owner,employee}') and not private.is_agent());

-- ---------------------------------------------------------------------------
-- GRANT del Data API (mismo patrón que 20261128150000_grants_data_api.sql). anon nada.
-- ---------------------------------------------------------------------------

revoke all on public.page from anon;
grant select, insert, update, delete on public.page to authenticated, service_role;
revoke truncate, references, trigger, maintain on public.page from anon, authenticated;
