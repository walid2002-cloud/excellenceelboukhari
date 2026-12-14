-- « Supprimer » un mois d'un élève en un seul clic, même si ce mois a un paiement
-- (cas du mois de novembre dupliqué : l'élève n'était pas là, le paiement n'a pas existé).
-- Supprimer le dernier mois (ex. décembre) arrête l'inscription au mois d'avant : il ne sera pas refacturé.
-- Rien n'est perdu : l'échéance, ses paiements et leur journal sont copiés dans
-- public.removed_months avant d'être retirés, et l'opération est notée dans audit_log.

create table if not exists public.removed_months (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null,
  period_month date not null,
  installment jsonb not null,
  payments jsonb not null default '[]'::jsonb,
  journal jsonb not null default '[]'::jsonb,
  removed_by uuid,
  removed_at timestamptz not null default now()
);
alter table public.removed_months enable row level security;
drop policy if exists removed_months_admin_read on public.removed_months;
create policy removed_months_admin_read on public.removed_months
  for select to authenticated using (public.current_app_role() = 'admin');

drop function if exists public.remove_student_month(uuid, date);

create or replace function public.remove_student_month(p_student_id uuid, p_month date, p_with_payments boolean default false)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_month date := date_trunc('month', p_month)::date;
  v_inst record;
  v_paid integer;
  v_count integer := 0;
  v_how text;
  v_payments jsonb;
  v_journal jsonb;
begin
  if public.current_app_role() is distinct from 'admin' then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.installments where student_id = p_student_id and period_month = v_month
  ) then
    raise exception 'Cet élève n''a pas ce mois.';
  end if;

  select coalesce(sum(p.amount_dh), 0) into v_paid
  from public.installments i
  join public.payments p on p.installment_id = i.id
  where i.student_id = p_student_id and i.period_month = v_month and p.voided_at is null;
  if v_paid > 0 and not p_with_payments then
    raise exception 'Cet élève a payé % DH pour ce mois. Confirmez pour supprimer le mois et ce paiement.', v_paid;
  end if;

  for v_inst in
    select i.*, e.start_month as e_start, e.end_month as e_end
    from public.installments i
    join public.enrollments e on e.id = i.enrollment_id
    where i.student_id = p_student_id and i.period_month = v_month
    for update of i, e
  loop
    select coalesce(jsonb_agg(to_jsonb(p) order by p.created_at), '[]'::jsonb) into v_payments
    from public.payments p where p.installment_id = v_inst.id;
    select coalesce(jsonb_agg(to_jsonb(j) order by j.created_at), '[]'::jsonb) into v_journal
    from public.payment_journal j
    join public.payments p on p.id = j.payment_id
    where p.installment_id = v_inst.id;

    insert into public.removed_months (student_id, period_month, installment, payments, journal, removed_by)
    values (
      p_student_id, v_month,
      jsonb_build_object('id', v_inst.id, 'enrollment_id', v_inst.enrollment_id, 'period_month', v_inst.period_month,
                         'due_date', v_inst.due_date, 'amount_due_dh', v_inst.amount_due_dh, 'created_at', v_inst.created_at),
      v_payments, v_journal, auth.uid()
    );

    delete from public.payment_journal j using public.payments p
      where p.id = j.payment_id and p.installment_id = v_inst.id;
    delete from public.payments where installment_id = v_inst.id;
    delete from public.installments where id = v_inst.id;

    if v_inst.e_start = v_month and (v_inst.e_end is null or v_inst.e_end > v_month) then
      update public.enrollments set start_month = (v_month + interval '1 month')::date where id = v_inst.enrollment_id;
      v_how := 'start_moved';
    elsif v_inst.e_start < v_month
      and (v_inst.e_end is null or v_inst.e_end >= v_month)
      and not exists (
        select 1 from public.installments later
        where later.enrollment_id = v_inst.enrollment_id and later.period_month > v_month
      ) then
      -- Dernier mois facturé : l'élève est parti avant ce mois. L'inscription s'arrête au mois précédent
      -- (sinon le mois suivant serait refacturé). « Ajouter un mois » la prolonge s'il revient.
      update public.enrollments set end_month = (v_month - interval '1 month')::date where id = v_inst.enrollment_id;
      v_how := 'end_moved';
    else
      insert into public.installment_skips (enrollment_id, period_month, created_by)
      values (v_inst.enrollment_id, v_month, auth.uid())
      on conflict do nothing;
      v_how := 'skipped';
    end if;

    insert into public.audit_log (actor_id, action, entity, entity_id, details)
    values (
      auth.uid(), 'installment_removed_month', 'installments', v_inst.id,
      jsonb_build_object(
        'student_id', p_student_id, 'period_month', v_month, 'amount_dh', v_inst.amount_due_dh,
        'enrollment_id', v_inst.enrollment_id, 'how', v_how,
        'payments_removed', jsonb_array_length(v_payments),
        'receipts', (select coalesce(jsonb_agg(x->>'receipt_number'), '[]'::jsonb) from jsonb_array_elements(v_payments) x)
      )
    );
    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

revoke all on function public.remove_student_month(uuid, date, boolean) from public;
grant execute on function public.remove_student_month(uuid, date, boolean) to authenticated;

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

    delete from public.installment_skips
    where enrollment_id = v_enrollment.id and period_month = v_month;

    if v_month < v_enrollment.start_month then
      update public.enrollments set start_month = v_month where id = v_enrollment.id;
    end if;
    if v_enrollment.end_month is not null and v_month > v_enrollment.end_month then
      -- Ajout du mois en cours (ou plus tard) : l'élève est revenu, l'inscription redevient ouverte.
      update public.enrollments
      set end_month = case when v_month >= date_trunc('month', timezone('Africa/Casablanca', now()))::date then null else v_month end
      where id = v_enrollment.id;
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

notify pgrst, 'reload schema';
