-- Retirer un mois facturé par erreur au début d'une inscription (mauvais mois de début).
-- Exemple : élève inscrit le 8 décembre mais inscription commencée en novembre → impayé fantôme.
-- Conditions : administrateur, aucun paiement (même annulé) sur ce mois, et ce mois doit être le
-- premier mois de l'inscription. L'inscription commence alors au mois suivant, pour que l'échéance
-- ne soit pas recréée, et l'opération est inscrite au journal d'audit.

create or replace function public.remove_unpaid_start_month(p_student_id uuid, p_month date)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_month date := date_trunc('month', p_month)::date;
  v_inst record;
  v_count integer := 0;
begin
  if public.current_app_role() is distinct from 'admin' then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.installments where student_id = p_student_id and period_month = v_month
  ) then
    raise exception 'Aucune échéance pour ce mois';
  end if;

  if exists (
    select 1
    from public.installments i
    join public.payments p on p.installment_id = i.id
    where i.student_id = p_student_id and i.period_month = v_month
  ) then
    raise exception 'Ce mois a déjà des paiements : il ne peut pas être retiré.';
  end if;

  for v_inst in
    select i.id, i.enrollment_id, i.amount_due_dh, e.start_month, e.end_month
    from public.installments i
    join public.enrollments e on e.id = i.enrollment_id
    where i.student_id = p_student_id and i.period_month = v_month
    for update of i, e
  loop
    if v_inst.start_month <> v_month then
      raise exception 'Seul le premier mois d''une inscription peut être retiré ici. Pour arrêter une matière, utilisez « Retirer ».';
    end if;
    if v_inst.end_month is not null and v_inst.end_month <= v_month then
      raise exception 'Cette inscription ne dure qu''un mois : retirez la matière à la place.';
    end if;

    delete from public.installments where id = v_inst.id;
    update public.enrollments
    set start_month = (v_month + interval '1 month')::date
    where id = v_inst.enrollment_id and start_month = v_month;

    insert into public.audit_log (actor_id, action, entity, entity_id, details)
    values (
      auth.uid(),
      'installment_removed_wrong_start',
      'installments',
      v_inst.id,
      jsonb_build_object(
        'student_id', p_student_id,
        'period_month', v_month,
        'amount_dh', v_inst.amount_due_dh,
        'enrollment_id', v_inst.enrollment_id
      )
    );
    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

revoke all on function public.remove_unpaid_start_month(uuid, date) from public;
grant execute on function public.remove_unpaid_start_month(uuid, date) to authenticated;

notify pgrst, 'reload schema';
