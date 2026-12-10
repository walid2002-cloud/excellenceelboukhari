create or replace function public.apply_student_reduction(
  p_student_id uuid,
  p_enrollment_id uuid,
  p_reduction_dh integer
) returns public.enrollments
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text := public.current_app_role();
  v_enrollment public.enrollments;
  v_plan_price integer;
  v_new_amount integer;
  v_reduction integer := greatest(coalesce(p_reduction_dh, 0), 0);
  v_month date := date_trunc('month', (now() at time zone 'Africa/Casablanca'))::date;
  v_paid integer;
  v_installment_id uuid;
begin
  if v_role is distinct from 'admin' and v_role is distinct from 'secretary' then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;

  select e.*
  into v_enrollment
  from public.enrollments e
  where e.id = p_enrollment_id
    and e.student_id = p_student_id
    and e.end_month is null;

  if not found then
    raise exception 'Formule active introuvable';
  end if;

  select p.price_dh
  into v_plan_price
  from public.plans p
  where p.id = v_enrollment.plan_id;

  if v_plan_price is null or v_plan_price <= 0 then
    raise exception 'Prix de formule introuvable';
  end if;

  if v_reduction >= v_plan_price then
    raise exception 'La réduction doit être inférieure au prix de la formule';
  end if;

  v_new_amount := v_plan_price - v_reduction;

  perform set_config('app.allow_amount_rewrite', 'on', true);

  update public.enrollments
  set monthly_amount_dh = v_new_amount
  where id = v_enrollment.id
  returning * into v_enrollment;

  select i.id,
         coalesce((
           select sum(pay.amount_dh)
           from public.payments pay
           where pay.installment_id = i.id
             and pay.voided_at is null
         ), 0)
  into v_installment_id, v_paid
  from public.installments i
  where i.enrollment_id = v_enrollment.id
    and i.period_month = v_month;

  if v_installment_id is not null then
    update public.installments
    set amount_due_dh = greatest(v_new_amount, v_paid)
    where id = v_installment_id;
  end if;

  insert into public.audit_log (actor_id, action, entity, entity_id, details)
  values (
    auth.uid(),
    'student_reduction_applied',
    'enrollments',
    v_enrollment.id,
    jsonb_build_object(
      'student_id', p_student_id,
      'reduction_dh', v_reduction,
      'monthly_amount_dh', v_new_amount,
      'plan_price_dh', v_plan_price
    )
  );

  return v_enrollment;
end;
$$;

grant execute on function public.apply_student_reduction(uuid, uuid, integer) to authenticated;
grant execute on function public.apply_student_reduction(uuid, uuid, integer) to service_role;
