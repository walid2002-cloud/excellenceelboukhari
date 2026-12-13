-- Retirer un mois à un élève (ex. mois dupliqué alors que l'élève n'était pas là).
-- L'administrateur peut retirer n'importe quel mois sans paiement :
--   * premier mois de l'inscription  → l'inscription commence au mois suivant ;
--   * dernier mois de l'inscription  → l'inscription s'arrête au mois précédent ;
--   * mois au milieu (ou inscription d'un seul mois) → le mois est noté « sauté »
--     (table installment_skips) pour que l'échéance ne soit jamais recréée.
-- Un mois avec un paiement (même annulé) ne peut pas être retiré : le reçu reste lié à ce mois.
-- « Ajouter un mois » efface le mois sauté si l'élève revient sur ce mois.

create table if not exists public.installment_skips (
  enrollment_id uuid not null references public.enrollments (id) on delete cascade,
  period_month date not null,
  created_by uuid,
  created_at timestamptz not null default now(),
  primary key (enrollment_id, period_month),
  constraint installment_skips_month check (period_month = date_trunc('month', period_month)::date)
);
alter table public.installment_skips enable row level security;
-- Aucune politique : seules les fonctions SECURITY DEFINER ci-dessous y accèdent.

create or replace function public.ensure_installments(p_through date)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role public.app_role;
  v_inserted integer;
begin
  v_role := public.current_app_role();
  if v_role is null or v_role not in ('admin', 'secretary') then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;

  insert into public.installments (
    enrollment_id, student_id, period_month, due_date, amount_due_dh
  )
  select
    e.id,
    e.student_id,
    m.month,
    case
      when m.month = e.start_month
        and st.enrolled_on > make_date(
          extract(year from m.month)::int,
          extract(month from m.month)::int,
          s.due_day
        )
      then st.enrolled_on
      else make_date(
        extract(year from m.month)::int,
        extract(month from m.month)::int,
        s.due_day
      )
    end,
    e.monthly_amount_dh
  from public.enrollments e
  join public.students st on st.id = e.student_id
  cross join public.app_settings s
  cross join lateral (
    select gs::date as month
    from generate_series(
      (date_trunc('month', p_through) - interval '36 months')::date,
      date_trunc('month', p_through)::date,
      interval '1 month'
    ) as gs
  ) m
  where st.status = 'active'
    and m.month >= e.start_month
    and m.month <= date_trunc('month', p_through)::date
    and (e.end_month is null or m.month <= e.end_month)
    and not exists (
      select 1 from public.installment_skips k
      where k.enrollment_id = e.id and k.period_month = m.month
    )
  on conflict (enrollment_id, period_month) do nothing;

  get diagnostics v_inserted = row_count;

  insert into public.group_members (student_id, group_id, joined_on)
  select j.student_id, j.group_id, j.start_month
  from public.scheduled_group_joins j
  join public.students st on st.id = j.student_id and st.status = 'active'
  where j.start_month <= date_trunc('month', p_through)::date
    and not exists (
      select 1 from public.group_members gm
      where gm.student_id = j.student_id and gm.group_id = j.group_id and gm.left_on is null
    );

  delete from public.scheduled_group_joins
  where start_month <= date_trunc('month', p_through)::date;

  return v_inserted;
end;
$$;

create or replace function public.remove_student_month(p_student_id uuid, p_month date)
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
  if v_paid > 0 then
    raise exception 'Cet élève a payé % DH pour ce mois. Annulez d''abord ce paiement (fiche de l''élève), puis retirez le mois.', v_paid;
  end if;

  if exists (
    select 1
    from public.installments i
    join public.payments p on p.installment_id = i.id
    where i.student_id = p_student_id and i.period_month = v_month
  ) then
    raise exception 'Ce mois garde un reçu annulé : il ne peut pas être retiré.';
  end if;

  for v_inst in
    select i.id, i.enrollment_id, i.amount_due_dh, e.start_month, e.end_month
    from public.installments i
    join public.enrollments e on e.id = i.enrollment_id
    where i.student_id = p_student_id and i.period_month = v_month
    for update of i, e
  loop
    delete from public.installments where id = v_inst.id;

    if v_inst.start_month = v_month and (v_inst.end_month is null or v_inst.end_month > v_month) then
      update public.enrollments
      set start_month = (v_month + interval '1 month')::date
      where id = v_inst.enrollment_id;
      v_how := 'start_moved';
    elsif v_inst.end_month = v_month and v_inst.start_month < v_month then
      update public.enrollments
      set end_month = (v_month - interval '1 month')::date
      where id = v_inst.enrollment_id;
      v_how := 'end_moved';
    else
      insert into public.installment_skips (enrollment_id, period_month, created_by)
      values (v_inst.enrollment_id, v_month, auth.uid())
      on conflict do nothing;
      v_how := 'skipped';
    end if;

    insert into public.audit_log (actor_id, action, entity, entity_id, details)
    values (
      auth.uid(),
      'installment_removed_month',
      'installments',
      v_inst.id,
      jsonb_build_object(
        'student_id', p_student_id,
        'period_month', v_month,
        'amount_dh', v_inst.amount_due_dh,
        'enrollment_id', v_inst.enrollment_id,
        'how', v_how
      )
    );
    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

revoke all on function public.remove_student_month(uuid, date) from public;
grant execute on function public.remove_student_month(uuid, date) to authenticated;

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

notify pgrst, 'reload schema';
