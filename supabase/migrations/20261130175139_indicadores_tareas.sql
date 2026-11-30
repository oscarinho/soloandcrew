create type public.task_value as enum ('vende', 'construye', 'mantiene');

alter table public.task
  add column value_tag public.task_value,
  add column started_at timestamptz;

create index task_workspace_completed_at_idx on public.task (workspace_id, completed_at)
  where completed_at is not null;

alter table public.profile
  add column wip_limit smallint not null default 3
    constraint profile_wip_limit_range check (wip_limit between 1 and 20);

create function private.task_stamp_started_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.status = 'pendiente' then
    new.started_at := null;
  elsif new.status = 'en_curso' and new.started_at is null then
    new.started_at := now();
  elsif new.status = 'hecho' and tg_op = 'UPDATE' then
    new.started_at := old.started_at;
  end if;
  return new;
end;
$$;

revoke all on function private.task_stamp_started_at() from public, anon, authenticated;

-- PostgreSQL ejecuta los triggers del mismo tipo por nombre, después de task_before_write.
create trigger task_stamp_started_at
  before insert or update of status on public.task
  for each row execute function private.task_stamp_started_at();

create function public.task_metrics(p_workspace uuid, p_weeks int default 8)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_member uuid := private.my_membership_id(p_workspace);
  v_timezone text;
  v_limit int;
  v_week date;
  v_cycle_start date;
  v_value_start date;
  v_end timestamptz;
begin
  if p_weeks is null or p_weeks not between 1 and 26 then
    raise exception 'El número de semanas debe estar entre 1 y 26' using errcode = '22023';
  end if;

  select timezone, wip_limit into v_timezone, v_limit
    from public.profile where user_id = v_user;
  v_timezone := coalesce(v_timezone, 'America/Guayaquil');
  v_week := date_trunc('week', now() at time zone v_timezone)::date;
  v_cycle_start := v_week - 7 * (p_weeks - 1);
  v_value_start := v_week - 21;
  v_end := (v_week + 7)::timestamp at time zone v_timezone;

  return (
    with completed as (
      select date_trunc('week', completed_at at time zone v_timezone)::date as week_start,
             extract(epoch from completed_at - coalesce(started_at, created_at)) / 86400 as cycle_days,
             value_tag
        from public.task
       where workspace_id = p_workspace
         and completed_at >= (least(v_cycle_start, v_value_start)::timestamp at time zone v_timezone)
         and completed_at < v_end
    ),
    weekly as (
      select week_start, count(*) as done
        from completed
       group by week_start
    ),
    cycle as (
      select count(*) as n,
             percentile_cont(0.5) within group (order by cycle_days) as median,
             percentile_cont(0.85) within group (order by cycle_days) as p85
        from completed
       where week_start >= v_cycle_start
    )
    select jsonb_build_object(
      'throughput', (
        select jsonb_agg(jsonb_build_object(
          'week_start', v_cycle_start + 7 * week_offset,
          'done', coalesce(weekly.done, 0)
        ) order by week_offset)
          from generate_series(0, p_weeks - 1) as weeks(week_offset)
          left join weekly on weekly.week_start = v_cycle_start + 7 * week_offset
      ),
      'cycle_days', (
        select case when n > 0 then jsonb_build_object(
          'median', round(median::numeric, 1), 'p85', round(p85::numeric, 1), 'n', n
        ) end from cycle
      ),
      'wip', jsonb_build_object(
        'in_progress', (
          select count(*) from public.task
           where workspace_id = p_workspace and status = 'en_curso'
             and (assignee_membership_id = v_member
                  or (assignee_membership_id is null and created_by = v_user))
        ),
        'limit', coalesce(v_limit, 3)
      ),
      'value_4w', (
        select jsonb_build_object(
          'vende', count(*) filter (where value_tag = 'vende'),
          'construye', count(*) filter (where value_tag = 'construye'),
          'mantiene', count(*) filter (where value_tag = 'mantiene'),
          'sin_valor', count(*) filter (where value_tag is null)
        ) from completed where week_start >= v_value_start
      )
    )
  );
end;
$$;

revoke all on function public.task_metrics(uuid, int) from public, anon;
grant execute on function public.task_metrics(uuid, int) to authenticated;
