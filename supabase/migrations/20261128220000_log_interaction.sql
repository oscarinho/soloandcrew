-- C4 — Registrar una conversación con siguiente paso, en un solo paso y atómico.
-- security invoker: cada insert/update pasa por la RLS de C1 (interaction,
-- opportunity) y C3b (task). Si algo falla, la función entera se deshace.

create function public.log_interaction(
  p_contact uuid,
  p_summary text,
  p_outcome text,
  p_evidence text,
  p_opportunity uuid default null,
  p_stage public.opportunity_stage default null,
  p_complete_task uuid default null,
  p_next_title text default null,
  p_next_due date default null
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ws uuid;
  v_outcome text := nullif(trim(coalesce(p_outcome, '')), '');
  v_next_title text := nullif(trim(coalesce(p_next_title, '')), '');
  v_evidence public.evidence_type;
  v_interaction uuid;
  v_next_task uuid;
  v_found uuid;
begin
  -- Contacto visible para quien llama (RLS). Si no lo ve, no existe para él.
  select c.workspace_id into v_ws from public.contact c where c.id = p_contact;
  if v_ws is null then
    raise exception 'Contacto no encontrado o sin permiso' using errcode = '42501';
  end if;

  if p_evidence is null or trim(p_evidence) = '' then
    v_evidence := 'observed';
  elsif trim(p_evidence) in ('observed', 'self_reported', 'measured') then
    v_evidence := trim(p_evidence)::public.evidence_type;
  else
    raise exception 'Tipo de evidencia no válido' using errcode = '22023';
  end if;

  if p_stage is not null and p_opportunity is null then
    raise exception 'La etapa necesita una oportunidad' using errcode = '22023';
  end if;
  if p_stage = 'perdida' and v_outcome is null then
    raise exception 'Perdida exige motivo (resultado)' using errcode = '22023';
  end if;
  if p_next_due is not null and v_next_title is null then
    raise exception 'El siguiente paso con fecha necesita título' using errcode = '22023';
  end if;

  -- La oportunidad debe ser del mismo workspace y del mismo contacto.
  if p_opportunity is not null then
    select o.id into v_found
      from public.opportunity o
     where o.id = p_opportunity
       and o.workspace_id = v_ws
       and o.contact_id = p_contact;
    if v_found is null then
      raise exception 'La oportunidad no es de este contacto' using errcode = '22023';
    end if;
  end if;

  -- 1. Conversación.
  insert into public.interaction (workspace_id, contact_id, opportunity_id, summary, outcome, evidence_type)
  values (v_ws, p_contact, p_opportunity, p_summary, v_outcome, v_evidence)
  returning id into v_interaction;

  -- 2. Etapa de la oportunidad. Perdida guarda el resultado como motivo.
  if p_stage is not null then
    update public.opportunity o
       set stage = p_stage,
           lost_reason = case when p_stage = 'perdida' then v_outcome else null end
     where o.workspace_id = v_ws
       and o.id = p_opportunity;
    if not found then
      raise exception 'Sin permiso para cambiar la oportunidad' using errcode = '42501';
    end if;
  end if;

  -- 3. Cerrar el seguimiento: del mismo workspace y del mismo contacto u oportunidad.
  if p_complete_task is not null then
    v_found := null;
    select t.id into v_found
      from public.task t
     where t.id = p_complete_task
       and t.workspace_id = v_ws
       and (t.contact_id = p_contact
            or (p_opportunity is not null and t.opportunity_id = p_opportunity));
    if v_found is null then
      raise exception 'La tarea no es de este contacto ni de esta oportunidad' using errcode = '22023';
    end if;
    update public.task t
       set status = 'hecho'
     where t.workspace_id = v_ws
       and t.id = p_complete_task;
    if not found then
      raise exception 'Sin permiso para cerrar la tarea' using errcode = '42501';
    end if;
  end if;

  -- 4. Siguiente paso enlazado al contacto y a la oportunidad.
  if v_next_title is not null then
    insert into public.task (workspace_id, title, due_on, contact_id, opportunity_id)
    values (v_ws, v_next_title, p_next_due, p_contact, p_opportunity)
    returning id into v_next_task;
  end if;

  return jsonb_build_object(
    'interaction_id', v_interaction,
    'completed_task_id', p_complete_task,
    'next_task_id', v_next_task
  );
end;
$$;

revoke all on function public.log_interaction(
  uuid, text, text, text, uuid, public.opportunity_stage, uuid, text, date
) from public, anon;
grant execute on function public.log_interaction(
  uuid, text, text, text, uuid, public.opportunity_stage, uuid, text, date
) to authenticated, service_role;
