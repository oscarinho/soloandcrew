alter table public.board_card
  add column task_id uuid,
  add constraint board_card_task_fkey foreign key (workspace_id, task_id)
    references public.task (workspace_id, id) on delete set null (task_id);

create unique index board_card_task_unique_idx on public.board_card (task_id)
  where task_id is not null;
create index board_card_workspace_task_idx on public.board_card (workspace_id, task_id);

create function private.board_card_task_audit()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if private.board_can_edit_cards(new.workspace_id, new.board_id) then
    insert into public.audit_event (workspace_id, actor_type, actor_user_id, membership_id,
      action, target_table, target_id, metadata)
    values (new.workspace_id, 'person', auth.uid(), private.my_membership_id(new.workspace_id),
      'board_card.task_link', 'board_card', new.id, pg_catalog.jsonb_build_object('task_id', new.task_id));
  end if;
  return null;
end;
$$;

revoke all on function private.board_card_task_audit() from public, anon, authenticated, service_role;

create trigger board_card_task_audit
  after update of task_id on public.board_card
  for each row when (new.task_id is not null and old.task_id is distinct from new.task_id)
  execute function private.board_card_task_audit();

create function public.board_card_create_task(p_card uuid)
returns uuid language plpgsql security invoker set search_path = ''
as $$
declare
  v_card public.board_card%rowtype;
  v_task uuid;
begin
  -- Bloquea la tarjeta antes de decidir si hace falta crear una tarea.
  select c.* into v_card from public.board_card c
    where c.id = p_card and c.archived_at is null
    for update;

  if not found then
    raise exception 'Acceso denegado' using errcode = '42501';
  end if;
  if v_card.task_id is not null then
    return v_card.task_id;
  end if;

  insert into public.task (workspace_id, title, due_on, notes)
    values (v_card.workspace_id, v_card.title, v_card.due_on, pg_catalog.left(v_card.description, 2000))
    returning id into v_task;

  update public.board_card set task_id = v_task
    where id = v_card.id and workspace_id = v_card.workspace_id;
  if not found then
    raise exception 'Acceso denegado' using errcode = '42501';
  end if;
  return v_task;
end;
$$;

create function public.board_card_link_task(p_card uuid, p_task uuid)
returns void language plpgsql security invoker set search_path = ''
as $$
declare
  v_card public.board_card%rowtype;
begin
  select c.* into v_card from public.board_card c
    where c.id = p_card and c.archived_at is null
    for update;

  if not found or not exists (
    select 1 from public.task t where t.workspace_id = v_card.workspace_id and t.id = p_task
  ) then
    raise exception 'Tarjeta o tarea no disponible' using errcode = '42501';
  end if;
  if v_card.task_id = p_task then
    return;
  end if;
  if v_card.task_id is not null then
    raise exception 'La tarjeta ya tiene una tarea' using errcode = '55000';
  end if;

  update public.board_card set task_id = p_task
    where id = v_card.id and workspace_id = v_card.workspace_id;
  if not found then
    raise exception 'Acceso denegado' using errcode = '42501';
  end if;
end;
$$;

create function public.board_card_unlink_task(p_card uuid)
returns void language plpgsql security invoker set search_path = ''
as $$
begin
  update public.board_card set task_id = null where id = p_card and archived_at is null;
  if not found then
    raise exception 'Acceso denegado' using errcode = '42501';
  end if;
end;
$$;

revoke all on function public.board_card_create_task(uuid), public.board_card_link_task(uuid, uuid),
  public.board_card_unlink_task(uuid) from public, anon;
grant execute on function public.board_card_create_task(uuid), public.board_card_link_task(uuid, uuid),
  public.board_card_unlink_task(uuid) to authenticated;
