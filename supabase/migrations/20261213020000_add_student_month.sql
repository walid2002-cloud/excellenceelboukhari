-- Ajouter un mois à un élève (ex. élève venu en novembre puis parti, ou mois oublié).
-- L'administrateur choisit les inscriptions (matières / packs) concernées. Pour chacune :
--   * si le mois est avant le début de l'inscription, l'inscription commence ce mois-là ;
--   * si le mois est après la fin de l'inscription, l'inscription s'arrête ce mois-là ;
--   * une échéance est créée pour ce mois, au prix figé de l'inscription.
-- L'opération est inscrite au journal d'audit.

create or replace function public.add_student_month(p_student_id uuid, p_month date, p_enrollment_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_month date := date_trunc('month', p_month)::date;
  v_due_day integer;
  v_enrollment record;
  v_count integer := 0;
  v_installment_id uuid;
begin
  if public.current_app_role() is distinct from 'admin' then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  if p_enrollment_ids is null or array_length(p_enrollment_ids, 1) is null then
    raise exception 'Choisissez au moins une matière.';
  end if;

  select due_day into v_due_day from public.app_settings limit 1;
  v_due_day := least(coalesce(v_due_day, 5), 28);

  for v_enrollment in
    select e.id, e.start_month, e.end_month, e.monthly_amount_dh
    from public.enrollments e
    where e.student_id = p_student_id and e.id = any (p_enrollment_ids)
    for update
  loop
    if exists (
      select 1 from public.installments
      where enrollment_id = v_enrollment.id and period_month = v_month
    ) then
      continue;
    end if;

    if v_month < v_enrollment.start_month then
      update public.enrollments set start_month = v_month where id = v_enrollment.id;
    end if;
    if v_enrollment.end_month is not null and v_month > v_enrollment.end_month then
      update public.enrollments set end_month = v_month where id = v_enrollment.id;
    end if;

    insert into public.installments (enrollment_id, student_id, period_month, due_date, amount_due_dh)
    values (
      v_enrollment.id,
      p_student_id,
      v_month,
      make_date(extract(year from v_month)::int, extract(month from v_month)::int, v_due_day),
      v_enrollment.monthly_amount_dh
    )
    returning id into v_installment_id;

    insert into public.audit_log (actor_id, action, entity, entity_id, details)
    values (
      auth.uid(),
      'installment_added_month',
      'installments',
      v_installment_id,
      jsonb_build_object(
        'student_id', p_student_id,
        'period_month', v_month,
        'amount_dh', v_enrollment.monthly_amount_dh,
        'enrollment_id', v_enrollment.id
      )
    );
    v_count := v_count + 1;
  end loop;

  if v_count = 0 then
    raise exception 'Cet élève a déjà ce mois pour les matières choisies.';
  end if;
  return v_count;
end;
$$;

revoke all on function public.add_student_month(uuid, date, uuid[]) from public;
grant execute on function public.add_student_month(uuid, date, uuid[]) to authenticated;

notify pgrst, 'reload schema';
