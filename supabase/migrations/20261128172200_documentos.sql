create function private.doc_tags_valid(tags text[])
returns boolean language sql immutable strict set search_path = ''
as $$
  select cardinality(tags) <= 20 and coalesce(array_ndims(tags), 1) = 1
    and not exists (
      select 1 from unnest(tags) as tag(value)
      where value is null or char_length(value) not between 1 and 40 or value <> lower(value)
    );
$$;
revoke all on function private.doc_tags_valid(text[]) from public, anon;
grant execute on function private.doc_tags_valid(text[]) to authenticated, service_role;

create table public.doc (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspace (id) on delete cascade,
  parent_id uuid,
  title text not null default '' constraint doc_title_check check (char_length(title) <= 200),
  icon text constraint doc_icon_check check (char_length(icon) <= 8),
  content jsonb not null default '[]' constraint doc_content_check
    check (jsonb_typeof(content) = 'array' and pg_column_size(content) <= 2097152),
  tags text[] not null default '{}' constraint doc_tags_check check (private.doc_tags_valid(tags)),
  position double precision not null default 0 constraint doc_position_check check (position between -1e12 and 1e12),
  search_tsv tsvector,
  version integer not null default 1 constraint doc_version_check check (version > 0),
  archived_at timestamptz,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  updated_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  constraint doc_parent_fkey foreign key (workspace_id, parent_id) references public.doc (workspace_id, id) on delete cascade
);

create index doc_search_idx on public.doc using gin (search_tsv);
create index doc_tags_idx on public.doc using gin (tags);
create index doc_tree_idx on public.doc (workspace_id, parent_id, position, id);

create function public.doc_blocks_text(blocks jsonb)
returns text language sql immutable set search_path = ''
as $$
  with recursive nodes(value, path) as (
    select blocks, array[]::bigint[]
    union all
    select child.value, n.path || child.position
    from nodes n
    cross join lateral (
      select entry.value, entry.ordinality as position
      from jsonb_array_elements(case when jsonb_typeof(n.value) = 'array' then n.value else '[]'::jsonb end)
        with ordinality as entry(value, ordinality)
      union all
      select entry.value, entry.position
      from (values (n.value -> 'content', 1::bigint), (n.value -> 'rows', 2::bigint),
        (n.value -> 'cells', 3::bigint), (n.value -> 'children', 4::bigint)) as entry(value, position)
      where entry.value is not null
    ) child
  )
  select coalesce(string_agg(
    case when jsonb_typeof(n.value) = 'string' then n.value #>> '{}'
      when jsonb_typeof(n.value -> 'text') = 'string' then n.value ->> 'text'
    end, ' ' order by n.path), '')
  from nodes n;
$$;
revoke all on function public.doc_blocks_text(jsonb) from public, anon;
grant execute on function public.doc_blocks_text(jsonb) to authenticated, service_role;

create function private.doc_check_tree()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_parent_depth integer;
  v_subtree_height integer := 1;
  v_cycle boolean;
begin
  if tg_op = 'UPDATE' then
    if new.id <> old.id or new.workspace_id <> old.workspace_id then
      raise exception 'No se puede cambiar la identidad del documento' using errcode = '23514';
    end if;
    if new.parent_id is not distinct from old.parent_id then return new; end if;
    -- Solo un administrador del árbol puede reubicar una rama existente.
    if public.has_role(old.workspace_id, '{contractor}') then
      raise exception 'No puedes mover el documento' using errcode = '42501';
    end if;
  end if;

  if tg_op = 'INSERT' and auth.uid() is not null and (
    private.is_agent() or not (
      public.has_role(new.workspace_id, '{owner,employee}') or
      (new.parent_id is not null and public.has_role(new.workspace_id, '{contractor}')
        and private.doc_can_access(new.workspace_id, new.parent_id))
    )
  ) then
    raise exception 'Acceso denegado' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('doc/' || new.workspace_id::text, 0));
  if new.parent_id = new.id then
    raise exception 'Un documento no puede ser su propio ancestro' using errcode = '23514';
  end if;
  if new.parent_id is null then return new; end if;

  with recursive ancestors(id, parent_id, depth) as (
    select d.id, d.parent_id, 1 from public.doc d
    where d.workspace_id = new.workspace_id and d.id = new.parent_id
    union all
    select d.id, d.parent_id, a.depth + 1 from ancestors a
    join public.doc d on d.workspace_id = new.workspace_id and d.id = a.parent_id
    where a.depth < 8 and a.id <> new.id
  )
  select coalesce(max(depth), 0), coalesce(bool_or(id = new.id), false) into v_parent_depth, v_cycle from ancestors;

  if v_parent_depth = 0 then
    raise exception 'Documento padre no disponible' using errcode = '23503';
  end if;
  if v_cycle then
    raise exception 'Un documento no puede ser su propio ancestro' using errcode = '23514';
  end if;

  if tg_op = 'UPDATE' then
    with recursive descendants(id, depth) as (
      select old.id, 1
      union all
      select d.id, child.depth + 1 from descendants child
      join public.doc d on d.workspace_id = new.workspace_id and d.parent_id = child.id
      where child.depth < 8
    )
    select max(depth) into v_subtree_height from descendants;
  end if;
  if v_parent_depth + v_subtree_height > 8 then
    raise exception 'El árbol admite hasta 8 niveles' using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function private.doc_check_tree() from public, anon, authenticated, service_role;
create trigger doc_check_tree before insert or update of parent_id, workspace_id, id on public.doc
  for each row execute function private.doc_check_tree();

create function private.doc_refresh_search()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if jsonb_typeof(new.content) <> 'array' or pg_column_size(new.content) > 2097152 then
    return new; -- El CHECK comunica el error sin intentar indexar contenido inválido.
  end if;
  if tg_op = 'INSERT' then
    new.version := 1;
    new.search_tsv := to_tsvector('spanish', new.title || ' ' || public.doc_blocks_text(new.content));
  else
    if new.content is distinct from old.content or new.title is distinct from old.title then
      new.version := old.version + 1;
      new.search_tsv := to_tsvector('spanish', new.title || ' ' || public.doc_blocks_text(new.content));
    else
      new.version := old.version;
      new.search_tsv := old.search_tsv;
    end if;
  end if;
  new.updated_at := now();
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  return new;
end;
$$;

revoke all on function private.doc_refresh_search() from public, anon, authenticated, service_role;
create trigger doc_refresh_search before insert or update on public.doc for each row execute function private.doc_refresh_search();

create function private.doc_can_access(ws uuid, doc_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select public.can_access(ws, 'project', doc_id) or exists (
    with recursive ancestors(id, parent_id, depth, path) as (
      select d.id, d.parent_id, 1, array[d.id] from public.doc d
      where d.workspace_id = ws and d.id = doc_id
      union all
      select d.id, d.parent_id, a.depth + 1, a.path || d.id
      from ancestors a
      join public.doc d on d.workspace_id = ws and d.id = a.parent_id
      where a.depth < 8 and not d.id = any(a.path)
    )
    select 1 from ancestors a where a.depth > 1 and public.can_access(ws, 'project', a.id)
  );
$$;

revoke all on function private.doc_can_access(uuid, uuid) from public, anon;
grant execute on function private.doc_can_access(uuid, uuid) to authenticated;

create function private.doc_can_edit(ws uuid, doc_id uuid)
returns boolean language sql stable set search_path = ''
as $$
  select not private.is_agent() and (
    public.has_role(ws, '{owner,employee}') or
    (public.has_role(ws, '{contractor}') and private.doc_can_access(ws, doc_id))
  );
$$;
revoke all on function private.doc_can_edit(uuid, uuid) from public, anon;
grant execute on function private.doc_can_edit(uuid, uuid) to authenticated;

alter table public.doc enable row level security;
revoke all on public.doc from public, anon;
grant select, insert, update, delete on public.doc to authenticated, service_role;
revoke truncate, references, trigger, maintain on public.doc from authenticated, service_role;

-- En INSERT ... RETURNING el helper estable aún no ve el documento nuevo.
-- La fila ya contiene el padre, por lo que también se puede validar desde él.
create policy doc_select on public.doc for select to authenticated
  using (
    (private.doc_can_access(workspace_id, id)
      or (parent_id is not null and private.doc_can_access(workspace_id, parent_id)))
    and private.agent_allows(workspace_id, 'read')
  );
create policy doc_insert on public.doc for insert to authenticated
  with check (not private.is_agent() and (
    public.has_role(workspace_id, '{owner,employee}') or
    (parent_id is not null and public.has_role(workspace_id, '{contractor}') and private.doc_can_access(workspace_id, parent_id))
  ));
create policy doc_update on public.doc for update to authenticated
  using (private.doc_can_edit(workspace_id, id))
  with check (private.doc_can_edit(workspace_id, id));
create policy doc_delete on public.doc for delete to authenticated
  using (public.has_role(workspace_id, '{owner,employee}') and not private.is_agent());

create function public.save_doc(p_id uuid, p_expected_version integer, p_title text, p_content jsonb)
returns integer language plpgsql security invoker set search_path = ''
as $$
declare
  v_ws uuid;
  v_version integer;
begin
  select d.workspace_id into v_ws from public.doc d where d.id = p_id;
  if not found or not private.doc_can_edit(v_ws, p_id) then
    raise exception 'Acceso denegado' using errcode = '42501';
  end if;
  update public.doc d set title = p_title, content = p_content
    where d.id = p_id and d.version = p_expected_version returning d.version into v_version;
  if not found then
    raise exception 'version_conflict' using errcode = '40001';
  end if;
  return v_version;
end;
$$;
revoke all on function public.save_doc(uuid, integer, text, jsonb) from public, anon, service_role;
grant execute on function public.save_doc(uuid, integer, text, jsonb) to authenticated;

create function private.doc_audit()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_workspace uuid := case when tg_op = 'DELETE' then old.workspace_id else new.workspace_id end;
  v_id uuid := case when tg_op = 'DELETE' then old.id else new.id end;
begin
  if exists (select 1 from public.workspace where id = v_workspace) then
    insert into public.audit_event (workspace_id, actor_type, actor_user_id, membership_id, action, target_table, target_id)
    values (v_workspace, 'person', auth.uid(), private.my_membership_id(v_workspace),
      case when tg_op = 'DELETE' then 'doc.delete' else 'doc.create' end, 'doc', v_id);
  end if;
  return null;
end;
$$;
revoke all on function private.doc_audit() from public, anon, authenticated, service_role;
create trigger doc_audit after insert or delete on public.doc for each row execute function private.doc_audit();
