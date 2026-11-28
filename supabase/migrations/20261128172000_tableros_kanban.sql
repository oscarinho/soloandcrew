create table public.board (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspace (id) on delete cascade,
  name text not null constraint board_name_check check (char_length(btrim(name)) between 1 and 120),
  description text,
  archived_at timestamptz,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id)
);

create table public.board_list (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  board_id uuid not null,
  name text not null constraint board_list_name_check check (char_length(btrim(name)) between 1 and 80),
  position double precision not null constraint board_list_position_check check (position between -1e12 and 1e12),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  unique (id, board_id),
  constraint board_list_board_fkey foreign key (workspace_id, board_id) references public.board (workspace_id, id) on delete cascade
);

create function private.board_labels_valid(labels text[])
returns boolean language sql immutable strict set search_path = ''
as $$
  select cardinality(labels) <= 10 and coalesce(array_ndims(labels), 1) = 1
    and not exists (
      select 1 from unnest(labels) as label(value)
      where value is null or char_length(value) not between 1 and 30 or value <> lower(value)
    );
$$;
revoke all on function private.board_labels_valid(text[]) from public, anon;
grant execute on function private.board_labels_valid(text[]) to authenticated, service_role;

create table public.board_card (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  board_id uuid not null,
  list_id uuid not null,
  title text not null constraint board_card_title_check check (char_length(btrim(title)) between 1 and 200),
  description text,
  position double precision not null constraint board_card_position_check check (position between -1e12 and 1e12),
  due_on date,
  labels text[] not null default '{}' constraint board_card_labels_check check (private.board_labels_valid(labels)),
  archived_at timestamptz,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  constraint board_card_board_fkey foreign key (workspace_id, board_id) references public.board (workspace_id, id) on delete cascade,
  constraint board_card_list_fkey foreign key (list_id, board_id) references public.board_list (id, board_id) on delete cascade
);

create index board_workspace_active_idx on public.board (workspace_id, archived_at, created_at desc);
create index board_list_position_idx on public.board_list (workspace_id, board_id, position, id);
create index board_card_position_idx on public.board_card (list_id, board_id, archived_at, position, id);

create trigger board_set_updated_at before update on public.board for each row execute function public.set_updated_at();
create trigger board_list_set_updated_at before update on public.board_list for each row execute function public.set_updated_at();
create trigger board_card_set_updated_at before update on public.board_card for each row execute function public.set_updated_at();

create function private.board_default_lists()
returns trigger language plpgsql set search_path = ''
as $$
begin
  insert into public.board_list (workspace_id, board_id, name, position)
  values (new.workspace_id, new.id, 'Por hacer', 1000),
    (new.workspace_id, new.id, 'En curso', 2000),
    (new.workspace_id, new.id, 'Hecho', 3000);
  return null;
end;
$$;
revoke all on function private.board_default_lists() from public, anon, authenticated, service_role;
create trigger board_default_lists after insert on public.board for each row execute function private.board_default_lists();

create function private.board_audit()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_workspace uuid := case when tg_op = 'DELETE' then old.workspace_id else new.workspace_id end;
  v_board uuid := case when tg_op = 'DELETE' then old.id else new.id end;
begin
  if exists (select 1 from public.workspace where id = v_workspace) then
    insert into public.audit_event (workspace_id, actor_type, actor_user_id, membership_id, action, target_table, target_id)
    values (v_workspace, 'person', auth.uid(), private.my_membership_id(v_workspace),
      case when tg_op = 'DELETE' then 'board.delete' else 'board.create' end, 'board', v_board);
  end if;
  return null;
end;
$$;
revoke all on function private.board_audit() from public, anon, authenticated, service_role;
create trigger board_audit after insert or delete on public.board for each row execute function private.board_audit();

alter table public.board enable row level security;
alter table public.board_list enable row level security;
alter table public.board_card enable row level security;
revoke all on table public.board, public.board_list, public.board_card from public, anon;
grant select, insert, update, delete on table public.board, public.board_list, public.board_card to authenticated, service_role;
revoke truncate, references, trigger, maintain on table public.board, public.board_list, public.board_card from authenticated, service_role;

create policy board_select on public.board for select to authenticated
  using (public.can_access(workspace_id, 'project', id) and private.agent_allows(workspace_id, 'read'));
create policy board_list_select on public.board_list for select to authenticated
  using (public.can_access(workspace_id, 'project', board_id) and private.agent_allows(workspace_id, 'read'));
create policy board_card_select on public.board_card for select to authenticated
  using (public.can_access(workspace_id, 'project', board_id) and private.agent_allows(workspace_id, 'read'));

create policy board_insert on public.board for insert to authenticated
  with check (public.has_role(workspace_id, '{owner,employee}') and not private.is_agent());
create policy board_update on public.board for update to authenticated
  using (public.has_role(workspace_id, '{owner,employee}') and not private.is_agent())
  with check (public.has_role(workspace_id, '{owner,employee}') and not private.is_agent());
create policy board_delete on public.board for delete to authenticated
  using (public.has_role(workspace_id, '{owner,employee}') and not private.is_agent());

create policy board_list_insert on public.board_list for insert to authenticated
  with check (public.has_role(workspace_id, '{owner,employee}') and not private.is_agent());
create policy board_list_update on public.board_list for update to authenticated
  using (public.has_role(workspace_id, '{owner,employee}') and not private.is_agent())
  with check (public.has_role(workspace_id, '{owner,employee}') and not private.is_agent());
create policy board_list_delete on public.board_list for delete to authenticated
  using (public.has_role(workspace_id, '{owner,employee}') and not private.is_agent());

create function private.board_can_edit_cards(ws uuid, board_id uuid)
returns boolean language sql stable set search_path = ''
as $$
  select not private.is_agent() and (
    public.has_role(ws, '{owner,employee}')
    or (public.has_role(ws, '{contractor}') and public.can_access(ws, 'project', board_id))
  );
$$;
revoke all on function private.board_can_edit_cards(uuid, uuid) from public, anon;
grant execute on function private.board_can_edit_cards(uuid, uuid) to authenticated;

create policy board_card_insert on public.board_card for insert to authenticated
  with check (private.board_can_edit_cards(workspace_id, board_id));
create policy board_card_update on public.board_card for update to authenticated
  using (private.board_can_edit_cards(workspace_id, board_id))
  with check (private.board_can_edit_cards(workspace_id, board_id));
create policy board_card_delete on public.board_card for delete to authenticated
  using (public.has_role(workspace_id, '{owner,employee}') and not private.is_agent());

-- El destino se expresa mediante una tarjeta ancla. Las lecturas, el eventual
-- renumerado y el movimiento usan el mismo orden y la misma transacción.
create function public.board_place_card(p_board uuid, p_card uuid, p_list uuid, p_before uuid default null)
returns boolean language plpgsql set search_path = ''
as $$
declare
  v_workspace uuid;
  v_prev double precision;
  v_next double precision;
  v_new double precision;
  v_renumbered boolean := false;
begin
  select b.workspace_id into v_workspace from public.board b where b.id = p_board;
  if not found or not private.board_can_edit_cards(v_workspace, p_board) then
    raise exception 'Acceso denegado' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('board/' || p_board::text, 0));
  if not exists (select 1 from public.board_list l where l.id = p_list and l.board_id = p_board)
    or not exists (select 1 from public.board_card c where c.id = p_card and c.board_id = p_board and c.archived_at is null)
    or p_before = p_card then
    return false;
  end if;

  loop
    if p_before is not null then
      select c.position into v_next from public.board_card c
        where c.id = p_before and c.list_id = p_list and c.archived_at is null;
      if not found then return false; end if;
    end if;
    select c.position into v_prev from public.board_card c
      where c.list_id = p_list and c.id <> p_card and c.archived_at is null
        and (p_before is null or (c.position, c.id) < (v_next, p_before))
      order by c.position desc, c.id desc limit 1;

    v_new := case
      when v_prev is null and v_next is null then 1000
      when v_prev is null then v_next - 1000
      when v_next is null then v_prev + 1000
      when v_next - v_prev >= 1e-6 then v_prev + (v_next - v_prev) / 2
    end;
    exit when v_new between -1e12 and 1e12 and (v_prev is null or v_new > v_prev)
      and (v_next is null or v_new < v_next);
    if v_renumbered then return false; end if;

    with ordered as (
      select c.id, row_number() over (order by c.position, c.id) * 1000 as position
      from public.board_card c where c.list_id = p_list and c.id <> p_card and c.archived_at is null
    )
    update public.board_card c set position = ordered.position from ordered where c.id = ordered.id;
    v_renumbered := true;
  end loop;

  update public.board_card c set list_id = p_list, position = v_new
    where c.id = p_card and c.board_id = p_board and c.archived_at is null;
  return found;
end;
$$;

create function public.board_shift_list(p_board uuid, p_list uuid, p_direction integer)
returns boolean language plpgsql set search_path = ''
as $$
declare
  v_workspace uuid;
  v_order uuid[];
  v_index integer;
  v_target uuid;
begin
  select b.workspace_id into v_workspace from public.board b where b.id = p_board;
  if not found or private.is_agent() or not public.has_role(v_workspace, '{owner,employee}') then
    raise exception 'Acceso denegado' using errcode = '42501';
  end if;
  if p_direction is null or p_direction not in (-1, 1) then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended('board/' || p_board::text, 0));
  select array_agg(l.id order by l.position, l.id) into v_order from public.board_list l where l.board_id = p_board;
  v_index := array_position(v_order, p_list);
  v_target := v_order[v_index + p_direction];
  if v_target is null then return false; end if;
  v_order[v_index + p_direction] := p_list;
  v_order[v_index] := v_target;
  update public.board_list l set position = ordered.ordinality * 1000
    from unnest(v_order) with ordinality as ordered(id, ordinality) where l.id = ordered.id;
  return true;
end;
$$;

revoke all on function public.board_place_card(uuid, uuid, uuid, uuid), public.board_shift_list(uuid, uuid, integer) from public, anon, service_role;
grant execute on function public.board_place_card(uuid, uuid, uuid, uuid), public.board_shift_list(uuid, uuid, integer) to authenticated;
