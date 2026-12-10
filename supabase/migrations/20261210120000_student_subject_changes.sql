-- Allow amount_due_dh = 0 when a paid month's total is reduced across multiple installments
alter table public.installments drop constraint if exists installments_amount_due_dh_check;
alter table public.installments add constraint installments_amount_due_dh_check check (amount_due_dh >= 0);

-- Performance indexes for Groupes -> Liste -> Fiche -> Modifier flow
create index if not exists enrollments_student_end_idx
  on public.enrollments (student_id, end_month, start_month);

create index if not exists group_members_student_active_idx
  on public.group_members (student_id)
  where left_on is null;

create index if not exists installments_period_student_idx
  on public.installments (period_month, student_id);

-- Atomic server-side subject/formula change with effective month
create or replace function public.apply_student_subject_change(
  p_student_id uuid,
  p_plan_ids uuid[],
  p_effective_month date,
  p_monthly_total_dh integer,
  p_add_group_id uuid default null,
  p_remove_subject_id uuid default null,
  p_change_kind text default 'update',
  p_subject_name text default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text := public.current_app_role();
  v_level uuid;
  v_current date := date_trunc('month', (now() at time zone 'Africa/Casablanca'))::date;
  v_eff date := date_trunc('month', p_effective_month)::date;
  v_prev_month date := (date_trunc('month', p_effective_month) - interval '1 month')::date;
  v_paid integer := 0;
  v_old_due integer := 0;
  v_due_day integer := 5;
  v_due_date date;
  v_plan_count integer;
  v_catalog_sum integer;
  v_remaining_total integer;
  v_rec record;
  v_idx integer := 0;
  v_amt integer;
  v_new_enrollment_id uuid;
  v_first_enrollment_id uuid;
  v_billed integer := 0;
  v_delta integer := 0;
begin
  if v_role is distinct from 'admin' and v_role is distinct from 'secretary' then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;

  if v_eff < v_current then
    raise exception 'Le mois d''application ne peut pas être dans le passé';
  end if;

  select level_id into v_level
  from public.students
  where id = p_student_id and status = 'active';
  if not found then
    raise exception 'Élève introuvable ou archivé';
  end if;

  perform public.assert_plan_set(v_level, p_plan_ids);

  select due_day into v_due_day from public.app_settings where id = 1;
  v_due_date := make_date(extract(year from v_eff)::int, extract(month from v_eff)::int, coalesce(v_due_day, 5));

  select coalesce(sum(monthly_amount_dh), 0) into v_old_due
  from public.enrollments
  where student_id = p_student_id
    and start_month <= v_eff
    and (end_month is null or end_month >= v_eff);

  select count(*), coalesce(sum(price_dh), 0)
  into v_plan_count, v_catalog_sum
  from public.plans
  where id = any (p_plan_ids);

  if p_monthly_total_dh is null or p_monthly_total_dh <= 0 then
    p_monthly_total_dh := v_catalog_sum;
  end if;

  perform set_config('app.allow_amount_rewrite', 'on', true);

  if v_eff > v_current then
    -- Future scheduled change: clean any later scheduled enrollments & unpaid installments
    delete from public.installments i
    using public.enrollments e
    where i.enrollment_id = e.id
      and e.student_id = p_student_id
      and e.start_month >= v_eff
      and not exists (
        select 1 from public.payments pay
        where pay.installment_id = i.id and pay.voided_at is null
      );

    delete from public.enrollments
    where student_id = p_student_id
      and start_month >= v_eff;

    update public.enrollments
    set end_month = greatest(start_month, v_prev_month)
    where student_id = p_student_id
      and start_month < v_eff
      and (end_month is null or end_month >= v_eff);

    v_remaining_total := p_monthly_total_dh;
    for v_rec in
      select id, price_dh from public.plans where id = any (p_plan_ids) order by price_dh desc, id
    loop
      v_idx := v_idx + 1;
      if v_idx = v_plan_count then
        v_amt := greatest(1, v_remaining_total);
      else
        v_amt := greatest(1, round((v_rec.price_dh::numeric / greatest(v_catalog_sum, 1)) * p_monthly_total_dh)::int);
        v_remaining_total := v_remaining_total - v_amt;
      end if;
      insert into public.enrollments (student_id, plan_id, monthly_amount_dh, start_month, created_by)
      values (p_student_id, v_rec.id, v_amt, v_eff, auth.uid());
    end loop;
  else
    -- Effective this month: preserve payments & receipts
    select coalesce(sum(pay.amount_dh), 0) into v_paid
    from public.payments pay
    join public.installments i on i.id = pay.installment_id
    where i.student_id = p_student_id
      and i.period_month = v_current
      and pay.voided_at is null;

    if v_paid = 0 then
      delete from public.installments
      where student_id = p_student_id and period_month = v_current;

      update public.enrollments
      set end_month = v_prev_month
      where student_id = p_student_id
        and start_month < v_current
        and (end_month is null or end_month >= v_current);

      delete from public.enrollments
      where student_id = p_student_id
        and start_month >= v_current;

      v_remaining_total := p_monthly_total_dh;
      for v_rec in
        select id, price_dh from public.plans where id = any (p_plan_ids) order by price_dh desc, id
      loop
        v_idx := v_idx + 1;
        if v_idx = v_plan_count then
          v_amt := greatest(1, v_remaining_total);
        else
          v_amt := greatest(1, round((v_rec.price_dh::numeric / greatest(v_catalog_sum, 1)) * p_monthly_total_dh)::int);
          v_remaining_total := v_remaining_total - v_amt;
        end if;
        insert into public.enrollments (student_id, plan_id, monthly_amount_dh, start_month, created_by)
        values (p_student_id, v_rec.id, v_amt, v_current, auth.uid())
        returning id into v_new_enrollment_id;

        insert into public.installments (enrollment_id, student_id, period_month, due_date, amount_due_dh)
        values (v_new_enrollment_id, p_student_id, v_current, v_due_date, v_amt);
      end loop;
    else
      -- Payments exist for current month
      delete from public.installments i
      where i.student_id = p_student_id
        and i.period_month = v_current
        and not exists (
          select 1 from public.payments pay
          where pay.installment_id = i.id and pay.voided_at is null
        );

      update public.enrollments
      set end_month = case when start_month < v_current then v_prev_month else v_current end
      where student_id = p_student_id
        and start_month <= v_current
        and (end_month is null or end_month >= v_current);

      delete from public.enrollments
      where student_id = p_student_id
        and start_month > v_current;

      v_remaining_total := p_monthly_total_dh;
      for v_rec in
        select id, price_dh from public.plans where id = any (p_plan_ids) order by price_dh desc, id
      loop
        v_idx := v_idx + 1;
        if v_idx = v_plan_count then
          v_amt := greatest(1, v_remaining_total);
        else
          v_amt := greatest(1, round((v_rec.price_dh::numeric / greatest(v_catalog_sum, 1)) * p_monthly_total_dh)::int);
          v_remaining_total := v_remaining_total - v_amt;
        end if;
        insert into public.enrollments (student_id, plan_id, monthly_amount_dh, start_month, created_by)
        values (p_student_id, v_rec.id, v_amt, v_current, auth.uid())
        returning id into v_new_enrollment_id;

        if v_first_enrollment_id is null then
          v_first_enrollment_id := v_new_enrollment_id;
        end if;
      end loop;

      select coalesce(sum(amount_due_dh), 0) into v_billed
      from public.installments
      where student_id = p_student_id and period_month = v_current;

      if p_monthly_total_dh > v_billed then
        v_delta := p_monthly_total_dh - v_billed;
        insert into public.installments (enrollment_id, student_id, period_month, due_date, amount_due_dh)
        values (v_first_enrollment_id, p_student_id, v_current, v_due_date, v_delta);
      elsif p_monthly_total_dh < v_billed then
        -- Lower amount due across current month's installments (newest first) while keeping all payments & receipts
        v_delta := v_billed - p_monthly_total_dh;
        for v_rec in
          select id, amount_due_dh from public.installments
          where student_id = p_student_id and period_month = v_current
          order by created_at desc
        loop
          exit when v_delta <= 0;
          v_amt := least(v_rec.amount_due_dh, v_delta);
          update public.installments
          set amount_due_dh = v_rec.amount_due_dh - v_amt
          where id = v_rec.id;
          v_delta := v_delta - v_amt;
        end loop;
      end if;
    end if;

    -- Sync group membership immediately when effective this month
    if p_add_group_id is not null then
      perform public.assign_group(p_student_id, p_add_group_id);
    end if;
    if p_remove_subject_id is not null then
      update public.group_members gm
      set left_on = current_date
      from public.groups g
      where gm.group_id = g.id
        and gm.student_id = p_student_id
        and gm.left_on is null
        and g.subject_id = p_remove_subject_id;
    end if;
  end if;

  insert into public.audit_log (actor_id, action, entity, entity_id, details)
  values (
    auth.uid(),
    'student_subject_change',
    'students',
    p_student_id,
    jsonb_build_object(
      'kind', p_change_kind,
      'subject_name', p_subject_name,
      'effective_month', v_eff,
      'old_due_dh', v_old_due,
      'new_due_dh', p_monthly_total_dh,
      'paid_dh', v_paid,
      'plan_ids', p_plan_ids
    )
  );

  return jsonb_build_object(
    'effective_month', v_eff,
    'old_due_dh', v_old_due,
    'new_due_dh', p_monthly_total_dh,
    'paid_dh', v_paid
  );
end;
$$;

create or replace function public.cancel_future_student_change(
  p_student_id uuid,
  p_effective_month date
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text := public.current_app_role();
  v_current date := date_trunc('month', (now() at time zone 'Africa/Casablanca'))::date;
  v_eff date := date_trunc('month', p_effective_month)::date;
  v_prev_month date := (date_trunc('month', p_effective_month) - interval '1 month')::date;
begin
  if v_role is distinct from 'admin' and v_role is distinct from 'secretary' then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  if v_eff <= v_current then
    raise exception 'Seul un changement futur peut être annulé';
  end if;

  delete from public.installments i
  using public.enrollments e
  where i.enrollment_id = e.id
    and e.student_id = p_student_id
    and e.start_month >= v_eff
    and not exists (
      select 1 from public.payments pay
      where pay.installment_id = i.id and pay.voided_at is null
    );

  delete from public.enrollments
  where student_id = p_student_id
    and start_month >= v_eff;

  update public.enrollments
  set end_month = null
  where student_id = p_student_id
    and end_month = v_prev_month;

  insert into public.audit_log (actor_id, action, entity, entity_id, details)
  values (
    auth.uid(),
    'student_subject_change_cancelled',
    'students',
    p_student_id,
    jsonb_build_object('effective_month', v_eff)
  );
end;
$$;

grant execute on function public.apply_student_subject_change(uuid, uuid[], date, integer, uuid, uuid, text, text) to authenticated;
grant execute on function public.apply_student_subject_change(uuid, uuid[], date, integer, uuid, uuid, text, text) to service_role;
grant execute on function public.cancel_future_student_change(uuid, date) to authenticated;
grant execute on function public.cancel_future_student_change(uuid, date) to service_role;
