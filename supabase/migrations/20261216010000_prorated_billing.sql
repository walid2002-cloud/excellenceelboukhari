-- Facturation selon la date d'inscription ou d'ajout d'une matière.
--   * du 1er au 14 inclus  : 100 % du tarif mensuel pour le mois en cours ;
--   * du 15 au 25 inclus   : 50 % du tarif mensuel pour le mois en cours ;
--   * du 26 à la fin du mois : un seul tarif complet qui couvre la fin du mois en cours
--     ET tout le mois suivant (la facturation démarre au mois suivant, rien n'est dû
--     pour les derniers jours du mois en cours).
-- Les tarifs viennent toujours du catalogue (plans) et des montants figés des inscriptions
-- (réductions comprises) : aucun montant n'est écrit en dur.
-- Les paiements, reçus et mois déjà facturés ne sont jamais modifiés.
-- Script idempotent : on peut le relancer sans risque.

-- 1) Mémoriser la règle sur l'inscription (pour que les échéances recréées gardent le même montant).
alter table public.enrollments add column if not exists first_month_pct smallint not null default 100;
alter table public.enrollments add column if not exists effective_on date;
alter table public.enrollments drop constraint if exists enrollments_first_month_pct;
alter table public.enrollments add constraint enrollments_first_month_pct
  check (first_month_pct between 1 and 100);

-- 2) Date du jour (Casablanca). Une date de test n'est acceptée que dans une session
--    ouverte directement par « postgres » (jamais via l'application).
create or replace function public.app_today()
returns date
language sql
stable
as $$
  select case
    when session_user = 'postgres'
      and nullif(current_setting('app.test_today', true), '') is not null
    then current_setting('app.test_today', true)::date
    else (now() at time zone 'Africa/Casablanca')::date
  end;
$$;

-- 3) Règle de facturation pour une date.
create or replace function public.billing_rule(p_date date)
returns table (rule text, pct integer, start_month date)
language sql
immutable
as $$
  select
    case
      when extract(day from p_date) <= 14 then 'full'
      when extract(day from p_date) <= 25 then 'half'
      else 'two_months'
    end,
    case when extract(day from p_date) between 15 and 25 then 50 else 100 end,
    case
      when extract(day from p_date) >= 26 then (date_trunc('month', p_date) + interval '1 month')::date
      else date_trunc('month', p_date)::date
    end;
$$;

-- 4) Génération des échéances (commune à tous les élèves ou à un seul).
create or replace function public.generate_installments(p_through date, p_student_id uuid default null)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inserted integer;
begin
  insert into public.installments (
    enrollment_id, student_id, period_month, due_date, amount_due_dh
  )
  select
    e.id,
    e.student_id,
    m.month,
    case
      when m.month = e.start_month
        and coalesce(e.effective_on, st.enrolled_on) > make_date(
          extract(year from m.month)::int,
          extract(month from m.month)::int,
          s.due_day
        )
        and date_trunc('month', coalesce(e.effective_on, st.enrolled_on))::date = m.month
      then coalesce(e.effective_on, st.enrolled_on)
      else make_date(
        extract(year from m.month)::int,
        extract(month from m.month)::int,
        s.due_day
      )
    end,
    case
      when m.month = e.start_month and e.first_month_pct < 100
      then greatest(1, round(e.monthly_amount_dh * e.first_month_pct / 100.0)::int)
      else e.monthly_amount_dh
    end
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
    and (p_student_id is null or e.student_id = p_student_id)
    and m.month >= e.start_month
    and m.month <= date_trunc('month', p_through)::date
    and (e.end_month is null or m.month <= e.end_month)
    and not exists (
      select 1 from public.installment_skips k
      where k.enrollment_id = e.id and k.period_month = m.month
    )
  on conflict (enrollment_id, period_month) do nothing;

  get diagnostics v_inserted = row_count;
  return v_inserted;
end;
$$;
revoke all on function public.generate_installments(date, uuid) from public, anon, authenticated;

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

  v_inserted := public.generate_installments(p_through, null);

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

-- 5) Un élève inscrit du 26 à la fin du mois rejoint son groupe tout de suite,
--    même si sa facturation démarre au mois suivant.
create or replace function public.assign_group(p_student_id uuid, p_group_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_level uuid;
  v_subject uuid;
  v_student_level uuid;
  v_covered boolean;
  v_today date := public.app_today();
  v_month date := date_trunc('month', public.app_today())::date;
begin
  if public.current_app_role() is null
     or public.current_app_role() not in ('admin', 'secretary') then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;

  select level_id, subject_id into v_level, v_subject
  from public.groups where id = p_group_id and active;
  if not found then
    raise exception 'Groupe introuvable';
  end if;

  select level_id into v_student_level from public.students
  where id = p_student_id and status = 'active';
  if not found then
    raise exception 'Élève introuvable ou archivé';
  end if;
  if v_student_level <> v_level then
    raise exception 'Ce groupe n''est pas du niveau de l''élève';
  end if;

  select exists (
    select 1
    from public.enrollments e
    join public.plan_subjects ps on ps.plan_id = e.plan_id
    where e.student_id = p_student_id
      and ps.subject_id = v_subject
      and (e.end_month is null or e.end_month >= v_month)
      and (
        e.start_month <= v_month
        or (
          e.effective_on is not null
          and e.effective_on <= v_today
          and e.start_month = (date_trunc('month', e.effective_on) + interval '1 month')::date
        )
      )
  ) into v_covered;
  if not v_covered then
    raise exception 'L''élève n''est pas inscrit à la matière de ce groupe';
  end if;

  update public.group_members gm
  set left_on = v_today
  from public.groups g
  where gm.group_id = g.id
    and gm.student_id = p_student_id
    and gm.left_on is null
    and g.subject_id = v_subject
    and gm.group_id <> p_group_id;

  if not exists (
    select 1 from public.group_members
    where student_id = p_student_id and group_id = p_group_id and left_on is null
  ) then
    insert into public.group_members (student_id, group_id, joined_on)
    values (p_student_id, p_group_id, v_today);
  end if;
end;
$$;

-- 6) Inscription d'un nouvel élève : la règle s'applique à toutes les matières / au pack choisi.
create or replace function public.create_student(
  p_first_name text,
  p_last_name text,
  p_level_id uuid,
  p_parent_name text,
  p_parent_phone text,
  p_enrolled_on date,
  p_notes text,
  p_plan_ids uuid[]
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role public.app_role;
  v_id uuid;
  v_on date := coalesce(p_enrolled_on, public.app_today());
  v_rule text;
  v_pct integer;
  v_start date;
begin
  v_role := public.current_app_role();
  if v_role is null or v_role not in ('admin', 'secretary') then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;

  if char_length(btrim(coalesce(p_first_name, ''))) = 0
     or char_length(btrim(coalesce(p_last_name, ''))) = 0 then
    raise exception 'Le nom et le prénom sont obligatoires';
  end if;

  perform public.assert_plan_set(p_level_id, p_plan_ids);
  select r.rule, r.pct, r.start_month into v_rule, v_pct, v_start from public.billing_rule(v_on) r;

  insert into public.students (
    first_name, last_name, level_id, parent_name, parent_phone,
    enrolled_on, notes, created_by
  ) values (
    btrim(p_first_name),
    btrim(p_last_name),
    p_level_id,
    nullif(btrim(coalesce(p_parent_name, '')), ''),
    nullif(btrim(coalesce(p_parent_phone, '')), ''),
    v_on,
    nullif(btrim(coalesce(p_notes, '')), ''),
    auth.uid()
  ) returning id into v_id;

  insert into public.enrollments (
    student_id, plan_id, monthly_amount_dh, start_month, created_by, first_month_pct, effective_on
  )
  select v_id, p.id, p.price_dh, v_start, auth.uid(), v_pct, v_on
  from public.plans p
  where p.id = any (p_plan_ids);

  -- Échéances de l'élève jusqu'au mois couvert (le mois suivant quand l'inscription a lieu après le 25).
  perform public.generate_installments(greatest(public.app_today(), v_on, v_start), v_id);

  insert into public.audit_log (actor_id, action, entity, entity_id, details)
  values (
    auth.uid(),
    'student_created',
    'students',
    v_id,
    jsonb_build_object(
      'plan_ids', p_plan_ids,
      'start_month', v_start,
      'enrolled_on', v_on,
      'billing_rule', v_rule,
      'first_month_pct', v_pct
    )
  );

  return v_id;
end;
$$;

-- 7) Ajout / retrait de matière. Nouveau paramètre p_effective_on (date d'ajout) :
--    la règle ne s'applique qu'à un AJOUT dans le mois en cours ; les autres matières gardent
--    leur facturation et leurs paiements.
drop function if exists public.apply_student_subject_change(uuid, uuid[], date, integer, uuid, uuid, text, text);

create or replace function public.apply_student_subject_change(
  p_student_id uuid,
  p_plan_ids uuid[],
  p_effective_month date,
  p_monthly_total_dh integer,
  p_add_group_id uuid default null,
  p_remove_subject_id uuid default null,
  p_change_kind text default 'update',
  p_subject_name text default null,
  p_effective_on date default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text := public.current_app_role();
  v_level uuid;
  v_today date := public.app_today();
  v_current date := date_trunc('month', public.app_today())::date;
  v_eff date := date_trunc('month', p_effective_month)::date;
  v_prev_month date;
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
  v_rule text := 'full';
  v_pct integer := 100;
  v_target integer;
  v_cut integer;
  v_added_monthly integer := 0;
  v_charged_now integer := 0;
  v_covered text[] := '{}';
  v_billed_before integer := 0;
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

  -- Ancien tarif du mois choisi (avant changement).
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
  v_added_monthly := greatest(p_monthly_total_dh - v_old_due, 0);

  -- Règle selon la date d'ajout (ajout dans le mois en cours seulement).
  if p_change_kind = 'add' and p_effective_on is not null and v_eff = v_current then
    if date_trunc('month', p_effective_on)::date <> v_current then
      raise exception 'La date d''ajout doit être dans le mois en cours.';
    end if;
    select r.rule, r.pct into v_rule, v_pct from public.billing_rule(p_effective_on) r;
    if v_rule = 'two_months' then
      -- Le tarif payé maintenant couvre la fin du mois ET le mois suivant.
      v_eff := (v_current + interval '1 month')::date;
      select coalesce(sum(monthly_amount_dh), 0) into v_old_due
      from public.enrollments
      where student_id = p_student_id
        and start_month <= v_eff
        and (end_month is null or end_month >= v_eff);
      v_added_monthly := greatest(p_monthly_total_dh - v_old_due, 0);
    end if;
  end if;

  v_prev_month := (v_eff - interval '1 month')::date;
  select due_day into v_due_day from public.app_settings where id = 1;
  v_due_date := make_date(extract(year from v_eff)::int, extract(month from v_eff)::int, coalesce(v_due_day, 5));

  perform set_config('app.allow_amount_rewrite', 'on', true);

  if v_eff > v_current then
    -- Changement programmé (ou ajout après le 25) : on nettoie les inscriptions futures non payées.
    delete from public.installments i
    using public.enrollments e
    where i.enrollment_id = e.id
      and e.student_id = p_student_id
      and e.start_month >= v_eff
      and not exists (
        select 1 from public.payments pay
        where pay.installment_id = i.id and pay.voided_at is null
      );

    delete from public.enrollments e
    where e.student_id = p_student_id
      and e.start_month >= v_eff
      and not exists (select 1 from public.installments i where i.enrollment_id = e.id);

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
      insert into public.enrollments (student_id, plan_id, monthly_amount_dh, start_month, created_by, effective_on)
      values (
        p_student_id, v_rec.id, v_amt, v_eff, auth.uid(),
        case when v_rule = 'two_months' then p_effective_on else null end
      );
    end loop;

    if v_rule = 'two_months' then
      -- Le mois suivant est facturé tout de suite (échéance normale) pour pouvoir encaisser maintenant.
      perform public.generate_installments(v_eff, p_student_id);
      v_charged_now := v_added_monthly;
      v_covered := array[to_char(v_current, 'YYYY-MM-01'), to_char(v_eff, 'YYYY-MM-01')];
      if p_add_group_id is not null then
        perform public.assign_group(p_student_id, p_add_group_id);
      end if;
    end if;
  else
    -- Changement dans le mois en cours : paiements et reçus conservés.
    select coalesce(sum(amount_due_dh), 0) into v_billed_before
    from public.installments
    where student_id = p_student_id and period_month = v_current;

    select coalesce(sum(pay.amount_dh), 0) into v_paid
    from public.payments pay
    join public.installments i on i.id = pay.installment_id
    where i.student_id = p_student_id
      and i.period_month = v_current
      and pay.voided_at is null;

    if v_paid = 0 then
      delete from public.installments i
      where i.student_id = p_student_id and i.period_month = v_current
        and not exists (select 1 from public.payments pay where pay.installment_id = i.id);
      -- Échéances gardées seulement pour leurs reçus annulés : plus rien n'y est dû.
      update public.installments
      set amount_due_dh = 0
      where student_id = p_student_id and period_month = v_current;

      update public.enrollments
      set end_month = v_prev_month
      where student_id = p_student_id
        and start_month < v_current
        and (end_month is null or end_month >= v_current);

      delete from public.enrollments e
      where e.student_id = p_student_id
        and e.start_month >= v_current
        and not exists (select 1 from public.installments i where i.enrollment_id = e.id);

      update public.enrollments
      set end_month = v_current
      where student_id = p_student_id
        and start_month >= v_current
        and (end_month is null or end_month > v_current);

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
        insert into public.enrollments (student_id, plan_id, monthly_amount_dh, start_month, created_by, effective_on)
        values (p_student_id, v_rec.id, v_amt, v_current, auth.uid(), p_effective_on)
        returning id into v_new_enrollment_id;

        insert into public.installments (enrollment_id, student_id, period_month, due_date, amount_due_dh)
        values (
          v_new_enrollment_id, p_student_id, v_current,
          greatest(make_date(extract(year from v_current)::int, extract(month from v_current)::int, coalesce(v_due_day, 5)),
                   least(coalesce(p_effective_on, v_today), (v_current + interval '1 month - 1 day')::date)),
          v_amt
        );
      end loop;
    else
      -- Paiements existants ce mois-ci : on garde les échéances payées.
      delete from public.installments i
      where i.student_id = p_student_id
        and i.period_month = v_current
        and not exists (
          select 1 from public.payments pay
          where pay.installment_id = i.id and pay.voided_at is null
        )
        and not exists (
          select 1 from public.payments pay
          where pay.installment_id = i.id
        );
      update public.installments i
      set amount_due_dh = 0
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

      delete from public.enrollments e
      where e.student_id = p_student_id
        and e.start_month > v_current
        and not exists (select 1 from public.installments i where i.enrollment_id = e.id);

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
        insert into public.enrollments (student_id, plan_id, monthly_amount_dh, start_month, created_by, effective_on)
        values (p_student_id, v_rec.id, v_amt, v_current, auth.uid(), p_effective_on)
        returning id into v_new_enrollment_id;

        if v_first_enrollment_id is null then
          v_first_enrollment_id := v_new_enrollment_id;
        end if;
        -- Le mois en cours de ces nouvelles inscriptions est porté par les échéances existantes
        -- (+ l'écart ci-dessous) : il ne doit jamais être recréé une deuxième fois.
        if v_new_enrollment_id <> v_first_enrollment_id then
          insert into public.installment_skips (enrollment_id, period_month, created_by)
          values (v_new_enrollment_id, v_current, auth.uid())
          on conflict do nothing;
        end if;
      end loop;

      select coalesce(sum(amount_due_dh), 0) into v_billed
      from public.installments
      where student_id = p_student_id and period_month = v_current;

      if p_monthly_total_dh > v_billed then
        v_delta := p_monthly_total_dh - v_billed;
        insert into public.installments (enrollment_id, student_id, period_month, due_date, amount_due_dh)
        values (
          v_first_enrollment_id, p_student_id, v_current,
          greatest(v_due_date, least(coalesce(p_effective_on, v_today), (v_current + interval '1 month - 1 day')::date)),
          v_delta
        );
      elsif p_monthly_total_dh < v_billed then
        v_delta := v_billed - p_monthly_total_dh;
        for v_rec in
          select id, amount_due_dh from public.installments
          where student_id = p_student_id and period_month = v_current
          order by created_at desc, amount_due_dh desc, id
        loop
          exit when v_delta <= 0;
          v_amt := least(v_rec.amount_due_dh, v_delta);
          update public.installments
          set amount_due_dh = v_rec.amount_due_dh - v_amt
          where id = v_rec.id;
          v_delta := v_delta - v_amt;
        end loop;
      elsif not exists (
        select 1 from public.installments
        where enrollment_id = v_first_enrollment_id and period_month = v_current
      ) then
        insert into public.installment_skips (enrollment_id, period_month, created_by)
        values (v_first_enrollment_id, v_current, auth.uid())
        on conflict do nothing;
      end if;
    end if;

    -- Ajout dans le mois en cours : on garde ce qui était déjà facturé ce mois-ci
    -- (même un premier mois à 50 %) et on ajoute seulement la part de la nouvelle matière :
    -- 100 % (1er au 14) ou 50 % (15 au 25).
    if p_change_kind = 'add' and p_effective_on is not null then
      v_charged_now := case when v_rule = 'half'
        then round(v_added_monthly * v_pct / 100.0)::int else v_added_monthly end;
      v_target := v_billed_before + v_charged_now;
      select coalesce(sum(amount_due_dh), 0) into v_billed
      from public.installments
      where student_id = p_student_id and period_month = v_current;
      if v_billed < v_target then
        select e.id into v_first_enrollment_id
        from public.enrollments e
        where e.student_id = p_student_id and e.start_month = v_current and e.end_month is null
        order by e.monthly_amount_dh desc, e.id
        limit 1;
        if exists (
          select 1 from public.installments
          where enrollment_id = v_first_enrollment_id and period_month = v_current
        ) then
          update public.installments
          set amount_due_dh = amount_due_dh + (v_target - v_billed)
          where enrollment_id = v_first_enrollment_id and period_month = v_current;
        else
          insert into public.installments (enrollment_id, student_id, period_month, due_date, amount_due_dh)
          values (
            v_first_enrollment_id, p_student_id, v_current,
            greatest(v_due_date, least(p_effective_on, (v_current + interval '1 month - 1 day')::date)),
            v_target - v_billed
          );
          delete from public.installment_skips
          where enrollment_id = v_first_enrollment_id and period_month = v_current;
        end if;
      elsif v_billed > v_target then
        v_cut := v_billed - v_target;
        for v_rec in
          select i.id, i.amount_due_dh,
                 coalesce((select sum(p.amount_dh) from public.payments p
                           where p.installment_id = i.id and p.voided_at is null), 0) as paid
          from public.installments i
          where i.student_id = p_student_id and i.period_month = v_current
          order by i.created_at desc, i.amount_due_dh desc, i.id
        loop
          exit when v_cut <= 0;
          v_amt := least(v_cut, greatest(v_rec.amount_due_dh - v_rec.paid, 0));
          if v_amt > 0 then
            update public.installments set amount_due_dh = v_rec.amount_due_dh - v_amt where id = v_rec.id;
            v_cut := v_cut - v_amt;
          end if;
        end loop;
      end if;
      v_covered := array[to_char(v_current, 'YYYY-MM-01')];
    elsif p_change_kind = 'add' then
      v_charged_now := v_added_monthly;
      v_covered := array[to_char(v_current, 'YYYY-MM-01')];
    end if;

    -- Groupes mis à jour tout de suite.
    if p_add_group_id is not null then
      perform public.assign_group(p_student_id, p_add_group_id);
    end if;
    if p_remove_subject_id is not null then
      update public.group_members gm
      set left_on = v_today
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
      'effective_on', p_effective_on,
      'billing_rule', v_rule,
      'old_due_dh', v_old_due,
      'new_due_dh', p_monthly_total_dh,
      'charged_now_dh', v_charged_now,
      'paid_dh', v_paid,
      'plan_ids', p_plan_ids
    )
  );

  return jsonb_build_object(
    'effective_month', v_eff,
    'billing_rule', v_rule,
    'old_due_dh', v_old_due,
    'new_due_dh', p_monthly_total_dh,
    'added_monthly_dh', v_added_monthly,
    'charged_now_dh', v_charged_now,
    'covered_months', to_jsonb(v_covered),
    'paid_dh', v_paid
  );
end;
$$;

grant execute on function public.apply_student_subject_change(uuid, uuid[], date, integer, uuid, uuid, text, text, date) to authenticated;
grant execute on function public.create_student(text, text, uuid, text, text, date, text, uuid[]) to authenticated;
grant execute on function public.assign_group(uuid, uuid) to authenticated;
grant execute on function public.ensure_installments(date) to authenticated;

notify pgrst, 'reload schema';
