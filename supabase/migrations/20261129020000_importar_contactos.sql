-- I1 — Importar contactos desde CSV.
-- import_batch registra cada lote importado (uno por contenido normalizado y
-- workspace) y public.import_contacts crea empresas y contactos en una sola
-- transacción. Reimportar el mismo lote devuelve el resultado original sin crear nada.

create table public.import_batch (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspace (id) on delete cascade,
  source text not null default 'csv' check (source in ('csv')),
  batch_key text not null check (batch_key ~ '^[0-9a-f]{64}$'),
  row_count integer not null check (row_count >= 0),
  created_count integer not null check (created_count >= 0 and created_count <= row_count),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (workspace_id, id),
  unique (workspace_id, batch_key)
);

-- ---------------------------------------------------------------------------
-- RLS: solo owner y employee (nunca agentes al escribir). Inmutable desde la API.
-- ---------------------------------------------------------------------------

alter table public.import_batch enable row level security;

create policy import_batch_select on public.import_batch
  for select to authenticated
  using (public.has_role(workspace_id, '{owner,employee}') and private.agent_allows(workspace_id, 'read'));

create policy import_batch_insert on public.import_batch
  for insert to authenticated
  with check (
    public.has_role(workspace_id, '{owner,employee}')
    and not private.is_agent()
    and created_by = auth.uid()
  );

revoke all on public.import_batch from anon;
grant select, insert on public.import_batch to authenticated;
grant select, insert, update, delete on public.import_batch to service_role;
revoke truncate, references, trigger, maintain on public.import_batch from anon, authenticated;

-- ---------------------------------------------------------------------------
-- import_contacts(p_workspace, p_batch_key, p_rows)
-- p_rows: arreglo de objetos {full_name, email, phone, company, source, notes}.
-- security invoker: cada insert pasa por la RLS de C1 (company, contact) y de
-- import_batch. Duplicado = mismo correo (minúsculas) o mismo nombre y empresa
-- (sin distinguir mayúsculas ni espacios), contra la base y dentro del lote.
-- ---------------------------------------------------------------------------

create function public.import_contacts(p_workspace uuid, p_batch_key text, p_rows jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_existing public.import_batch;
  v_batch uuid;
  v_row jsonb;
  v_name text;
  v_email text;
  v_phone text;
  v_company text;
  v_source text;
  v_notes text;
  v_company_id uuid;
  v_total integer;
  v_created integer := 0;
  v_companies integer := 0;
begin
  if p_workspace is null
     or not public.has_role(p_workspace, '{owner,employee}')
     or private.is_agent() then
    raise exception 'Solo el dueño o un empleado pueden importar contactos' using errcode = '42501';
  end if;

  if p_batch_key is null or p_batch_key !~ '^[0-9a-f]{64}$' then
    raise exception 'Clave de lote no válida' using errcode = '22023';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'Las filas deben ser un arreglo' using errcode = '22023';
  end if;
  v_total := jsonb_array_length(p_rows);
  if v_total > 2000 then
    raise exception 'Máximo 2000 filas por lote' using errcode = '22023';
  end if;

  -- Serializa importaciones del mismo lote: la segunda espera y ve la primera.
  perform pg_advisory_xact_lock(hashtextextended(p_workspace::text || ':' || p_batch_key, 0));

  select * into v_existing
    from public.import_batch b
   where b.workspace_id = p_workspace
     and b.batch_key = p_batch_key;
  if found then
    return jsonb_build_object(
      'batch_id', v_existing.id,
      'row_count', v_existing.row_count,
      'created_count', v_existing.created_count,
      'duplicate_count', v_existing.row_count - v_existing.created_count,
      'already_imported', true
    );
  end if;

  for v_row in select value from jsonb_array_elements(p_rows)
  loop
    if jsonb_typeof(v_row) <> 'object' then
      raise exception 'Cada fila debe ser un objeto' using errcode = '22023';
    end if;

    v_name := regexp_replace(trim(coalesce(v_row ->> 'full_name', '')), '\s+', ' ', 'g');
    v_email := nullif(lower(trim(coalesce(v_row ->> 'email', ''))), '');
    v_phone := nullif(trim(coalesce(v_row ->> 'phone', '')), '');
    v_company := nullif(regexp_replace(trim(coalesce(v_row ->> 'company', '')), '\s+', ' ', 'g'), '');
    v_source := nullif(trim(coalesce(v_row ->> 'source', '')), '');
    v_notes := nullif(trim(coalesce(v_row ->> 'notes', '')), '');

    if v_name = '' or length(v_name) > 160 then
      raise exception 'Nombre vacío o demasiado largo' using errcode = '22023';
    end if;
    if v_email is not null and (length(v_email) > 254 or v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$') then
      raise exception 'Correo no válido' using errcode = '22023';
    end if;
    if length(coalesce(v_phone, '')) > 40
       or length(coalesce(v_company, '')) > 160
       or length(coalesce(v_source, '')) > 200
       or length(coalesce(v_notes, '')) > 2000 then
      raise exception 'Campo demasiado largo' using errcode = '22023';
    end if;

    -- Duplicado por correo (las filas ya creadas en este lote también cuentan).
    if v_email is not null and exists (
      select 1 from public.contact c
       where c.workspace_id = p_workspace
         and c.email = v_email
    ) then
      continue;
    end if;

    -- Duplicado por nombre y empresa (sin empresa = sin empresa).
    if exists (
      select 1
        from public.contact c
        left join public.company co
          on co.workspace_id = c.workspace_id and co.id = c.company_id
       where c.workspace_id = p_workspace
         and lower(regexp_replace(trim(c.full_name), '\s+', ' ', 'g')) = lower(v_name)
         and coalesce(lower(regexp_replace(trim(co.name), '\s+', ' ', 'g')), '') = coalesce(lower(v_company), '')
    ) then
      continue;
    end if;

    v_company_id := null;
    if v_company is not null then
      select co.id into v_company_id
        from public.company co
       where co.workspace_id = p_workspace
         and lower(regexp_replace(trim(co.name), '\s+', ' ', 'g')) = lower(v_company)
       order by co.created_at, co.id
       limit 1;
      if v_company_id is null then
        insert into public.company (workspace_id, name)
        values (p_workspace, v_company)
        returning id into v_company_id;
        v_companies := v_companies + 1;
      end if;
    end if;

    insert into public.contact (workspace_id, company_id, full_name, email, phone, source, notes)
    values (p_workspace, v_company_id, v_name, v_email, v_phone, v_source, v_notes);
    v_created := v_created + 1;
  end loop;

  insert into public.import_batch (workspace_id, source, batch_key, row_count, created_count, created_by)
  values (p_workspace, 'csv', p_batch_key, v_total, v_created, auth.uid())
  returning id into v_batch;

  return jsonb_build_object(
    'batch_id', v_batch,
    'row_count', v_total,
    'created_count', v_created,
    'duplicate_count', v_total - v_created,
    'companies_created', v_companies,
    'already_imported', false
  );
end;
$$;

revoke all on function public.import_contacts(uuid, text, jsonb) from public, anon;
grant execute on function public.import_contacts(uuid, text, jsonb) to authenticated, service_role;
