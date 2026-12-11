-- Fiche élève : suppression d'une fiche créée par erreur, archivage avec date de retrait,
-- et ajout d'une matière au mois en cours ou à un mois futur.
-- Migration additive : aucune donnée existante n'est supprimée ni réinitialisée.

-- ---------------------------------------------------------------------------
-- Inscriptions à un groupe programmées pour un mois futur
-- ---------------------------------------------------------------------------

create table if not exists public.scheduled_group_joins (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students (id) on delete cascade,
  group_id uuid not null references public.groups (id),
  start_month date not null,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  constraint scheduled_group_joins_month check (start_month = date_trunc('month', start_month)::date),
  unique (student_id, group_id)
);

alter table public.scheduled_group_joins enable row level security;

drop policy if exists scheduled_group_joins_read on public.scheduled_group_joins;
create policy scheduled_group_joins_read on public.scheduled_group_joins
  for select to authenticated
  using (public.current_app_role() in ('admin', 'secretary'));

alter table public.students add column if not exists archived_on date;

create or replace function public.casablanca_month()
returns date
language sql
stable
as $$
  select date_trunc('month', (now() at time zone 'Africa/Casablanca'))::date;
$$;

-- ensure_installments active aussi les groupes programmés dont le mois est arrivé.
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

-- ---------------------------------------------------------------------------
-- Suppression d'une fiche créée par erreur (aucun paiement, aucun reçu)
-- ---------------------------------------------------------------------------

create or replace function public.delete_student(p_student_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student public.students;
begin
  if public.current_app_role() is distinct from 'admin' then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;

  select * into v_student from public.students where id = p_student_id for update;
  if not found then
    raise exception 'Élève introuvable';
  end if;

  if exists (select 1 from public.payments where student_id = p_student_id) then
    raise exception 'Cet élève a déjà des paiements ou des reçus : archivez-le au lieu de le supprimer.';
  end if;

  delete from public.students where id = p_student_id;

  insert into public.audit_log (actor_id, action, entity, entity_id, details)
  values (
    auth.uid(),
    'student_deleted',
    'students',
    p_student_id,
    jsonb_build_object(
      'first_name', v_student.first_name,
      'last_name', v_student.last_name,
      'level_id', v_student.level_id,
      'photo_path', v_student.photo_path
    )
  );

  return jsonb_build_object('photo_path', v_student.photo_path);
end;
$$;

-- ---------------------------------------------------------------------------
-- Archivage avec date de retrait
-- ---------------------------------------------------------------------------

create or replace function public.archive_student(p_student_id uuid, p_on date)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student public.students;
  v_on date := coalesce(p_on, (now() at time zone 'Africa/Casablanca')::date);
  v_month date := date_trunc('month', coalesce(p_on, (now() at time zone 'Africa/Casablanca')::date))::date;
begin
  if public.current_app_role() is distinct from 'admin' then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;

  select * into v_student from public.students where id = p_student_id for update;
  if not found then
    raise exception 'Élève introuvable';
  end if;
  if v_student.status = 'archived' then
    raise exception 'Cet élève est déjà archivé.';
  end if;

  -- Échéances après le mois de retrait : supprimées si aucun paiement n'y est rattaché.
  delete from public.installments i
  where i.student_id = p_student_id
    and i.period_month > v_month
    and not exists (select 1 from public.payments p where p.installment_id = i.id);

  -- Inscriptions programmées après le mois de retrait et sans échéance restante.
  delete from public.enrollments e
  where e.student_id = p_student_id
    and e.start_month > v_month
    and not exists (select 1 from public.installments i where i.enrollment_id = e.id);

  update public.enrollments
  set end_month = greatest(start_month, v_month)
  where student_id = p_student_id
    and (end_month is null or end_month > v_month);

  update public.group_members
  set left_on = greatest(joined_on, v_on)
  where student_id = p_student_id
    and left_on is null;

  delete from public.scheduled_group_joins where student_id = p_student_id;

  update public.students
  set status = 'archived', archived_on = v_on
  where id = p_student_id;

  insert into public.audit_log (actor_id, action, entity, entity_id, details)
  values (
    auth.uid(),
    'student_archived',
    'students',
    p_student_id,
    jsonb_build_object('archived_on', v_on, 'last_month', v_month)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Ajout d'une matière : calcul (aperçu) puis application
-- ---------------------------------------------------------------------------

create or replace function public.preview_add_subject(
  p_student_id uuid,
  p_subject_id uuid,
  p_month date
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role public.app_role := public.current_app_role();
  v_level uuid;
  v_status public.student_status;
  v_current date := public.casablanca_month();
  v_month date := date_trunc('month', p_month)::date;
  v_subjects uuid[];
  v_target uuid[];
  v_plan public.plans;
  v_replace uuid[] := '{}';
  v_discount integer := 0;
  v_new_amount integer;
  v_current_total integer := 0;
  v_kept_total integer := 0;
  v_collected integer := 0;
  v_current_names text[];
  v_subject_name text;
begin
  if v_role is null or v_role not in ('admin', 'secretary') then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  if p_month is null then
    raise exception 'Choisissez le mois d''application.';
  end if;
  if v_month < v_current then
    raise exception 'Le mois d''application ne peut pas être passé.';
  end if;

  select level_id, status into v_level, v_status from public.students where id = p_student_id;
  if not found then
    raise exception 'Élève introuvable';
  end if;
  if v_status <> 'active' then
    raise exception 'Cet élève est archivé.';
  end if;

  select name into v_subject_name from public.subjects where id = p_subject_id;
  if v_subject_name is null then
    raise exception 'Matière introuvable';
  end if;

  if exists (
    select 1 from public.enrollments e
    where e.student_id = p_student_id and e.start_month > v_month
  ) then
    raise exception 'Un changement de formule est déjà programmé après ce mois.';
  end if;

  -- Offre en vigueur pour le mois choisi.
  select
    coalesce(array_agg(distinct ps.subject_id) filter (where ps.subject_id is not null), '{}'),
    coalesce(array_agg(distinct p.name), '{}')
  into v_subjects, v_current_names
  from public.enrollments e
  join public.plans p on p.id = e.plan_id
  left join public.plan_subjects ps on ps.plan_id = e.plan_id
  where e.student_id = p_student_id
    and e.start_month <= v_month
    and (e.end_month is null or e.end_month >= v_month);

  select coalesce(sum(e.monthly_amount_dh), 0) into v_current_total
  from public.enrollments e
  where e.student_id = p_student_id
    and e.start_month <= v_month
    and (e.end_month is null or e.end_month >= v_month);

  if p_subject_id = any (v_subjects) then
    raise exception 'L''élève suit déjà cette matière pour ce mois.';
  end if;

  v_target := array_append(v_subjects, p_subject_id);

  -- 1) Une formule du catalogue couvre exactement l'ensemble des matières (pack).
  select p.* into v_plan
  from public.plans p
  where p.level_id = v_level
    and p.active
    and (select array_agg(ps.subject_id order by ps.subject_id) from public.plan_subjects ps where ps.plan_id = p.id)
        = (select array_agg(x order by x) from unnest(v_target) as x)
  order by p.price_dh asc
  limit 1;

  if found and cardinality(v_subjects) > 0 then
    select coalesce(array_agg(e.id), '{}'),
           greatest(coalesce(sum(p.price_dh), 0) - coalesce(sum(e.monthly_amount_dh), 0), 0)
    into v_replace, v_discount
    from public.enrollments e
    join public.plans p on p.id = e.plan_id
    where e.student_id = p_student_id
      and e.start_month <= v_month
      and (e.end_month is null or e.end_month >= v_month);
  elsif not found then
    -- 2) Sinon, la matière seule.
    select p.* into v_plan
    from public.plans p
    where p.level_id = v_level
      and p.active
      and (select array_agg(ps.subject_id) from public.plan_subjects ps where ps.plan_id = p.id) = array[p_subject_id]
    order by p.price_dh asc
    limit 1;
    if not found then
      raise exception 'Aucun tarif actif au catalogue pour cette matière à ce niveau.';
    end if;
  end if;

  v_new_amount := greatest(v_plan.price_dh - v_discount, 1);

  select coalesce(sum(e.monthly_amount_dh), 0) into v_kept_total
  from public.enrollments e
  where e.student_id = p_student_id
    and e.start_month <= v_month
    and (e.end_month is null or e.end_month >= v_month)
    and not (e.id = any (v_replace));

  select coalesce(sum(pay.amount_dh), 0) into v_collected
  from public.payments pay
  join public.installments i on i.id = pay.installment_id
  where i.student_id = p_student_id
    and i.period_month = v_month
    and pay.voided_at is null;

  return jsonb_build_object(
    'month', v_month,
    'is_current', v_month = v_current,
    'subject', v_subject_name,
    'current_offer', v_current_names,
    'current_monthly', v_current_total,
    'new_plan_id', v_plan.id,
    'new_plan_name', v_plan.name,
    'new_plan_price', v_plan.price_dh,
    'discount', v_discount,
    'new_plan_amount', v_new_amount,
    'replaced_enrollments', to_jsonb(v_replace),
    'new_monthly', v_kept_total + v_new_amount,
    'collected', v_collected,
    'to_collect', greatest(v_kept_total + v_new_amount - v_collected, 0)
  );
end;
$$;

create or replace function public.add_subject(
  p_student_id uuid,
  p_subject_id uuid,
  p_group_id uuid,
  p_month date
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_preview jsonb;
  v_month date := date_trunc('month', p_month)::date;
  v_current date := public.casablanca_month();
  v_today date := (now() at time zone 'Africa/Casablanca')::date;
  v_level uuid;
  v_new uuid;
  v_amount integer;
  v_replace uuid[];
  v_period date;
  v_primary uuid;
  v_group uuid := p_group_id;
  v_group_count integer;
  v_installment uuid;
  v_due integer;
  v_paid integer;
begin
  if public.current_app_role() is null or public.current_app_role() not in ('admin', 'secretary') then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;

  -- Un seul ajout à la fois par élève (double clic).
  perform pg_advisory_xact_lock(hashtextextended('add_subject:' || p_student_id::text, 0));

  perform public.ensure_installments(v_today);

  v_preview := public.preview_add_subject(p_student_id, p_subject_id, p_month);
  v_amount := (v_preview ->> 'new_plan_amount')::integer;
  select coalesce(array_agg(x::uuid), '{}') into v_replace
  from jsonb_array_elements_text(v_preview -> 'replaced_enrollments') as x;

  select level_id into v_level from public.students where id = p_student_id;

  -- Groupe : celui choisi, sinon l'unique groupe actif de la matière.
  if v_group is null then
    select count(*), (array_agg(id))[1] into v_group_count, v_group
    from public.groups
    where level_id = v_level and subject_id = p_subject_id and active;
    if v_group_count > 1 then
      raise exception 'Choisissez le groupe de cette matière.';
    end if;
  elsif not exists (
    select 1 from public.groups
    where id = v_group and level_id = v_level and subject_id = p_subject_id and active
  ) then
    raise exception 'Ce groupe ne correspond pas à la matière ou au niveau.';
  end if;

  insert into public.enrollments (student_id, plan_id, monthly_amount_dh, start_month, created_by)
  values (p_student_id, (v_preview ->> 'new_plan_id')::uuid, v_amount, v_month, auth.uid())
  returning id into v_new;

  perform set_config('app.allow_amount_rewrite', 'on', true);

  -- Échéances déjà créées à partir du mois choisi : on met à jour l'existante au lieu d'en créer une deuxième.
  for v_period in
    select distinct i.period_month
    from public.installments i
    where i.enrollment_id = any (v_replace) and i.period_month >= v_month
    order by 1
  loop
    select i.id into v_primary
    from public.installments i
    where i.enrollment_id = any (v_replace) and i.period_month = v_period
    order by (select coalesce(sum(p.amount_dh), 0) from public.payments p
              where p.installment_id = i.id and p.voided_at is null) desc, i.created_at
    limit 1;

    if exists (
      select 1 from public.installments i
      join public.payments p on p.installment_id = i.id
      where i.enrollment_id = any (v_replace) and i.period_month = v_period and i.id <> v_primary
    ) then
      raise exception 'Plusieurs formules ont déjà des paiements pour ce mois : ajustement automatique impossible.';
    end if;

    delete from public.installments i
    where i.enrollment_id = any (v_replace) and i.period_month = v_period and i.id <> v_primary;

    update public.installments
    set enrollment_id = v_new,
        amount_due_dh = greatest(
          v_amount,
          (select coalesce(sum(p.amount_dh), 0) from public.payments p
           where p.installment_id = v_primary and p.voided_at is null)
        )
    where id = v_primary;
  end loop;

  -- Les anciennes formules s'arrêtent au mois précédent (ou disparaissent si elles n'avaient pas commencé).
  update public.enrollments
  set end_month = (v_month - interval '1 month')::date
  where id = any (v_replace) and start_month < v_month;

  delete from public.enrollments e
  where e.id = any (v_replace) and e.start_month >= v_month
    and not exists (select 1 from public.installments i where i.enrollment_id = e.id);

  perform public.ensure_installments(v_today);

  if v_group is not null then
    if v_month <= v_current then
      update public.group_members gm
      set left_on = v_today
      from public.groups g
      where gm.group_id = g.id and gm.student_id = p_student_id and gm.left_on is null
        and g.subject_id = p_subject_id and gm.group_id <> v_group;
      insert into public.group_members (student_id, group_id, joined_on)
      select p_student_id, v_group, v_today
      where not exists (
        select 1 from public.group_members
        where student_id = p_student_id and group_id = v_group and left_on is null
      );
    else
      insert into public.scheduled_group_joins (student_id, group_id, start_month, created_by)
      values (p_student_id, v_group, v_month, auth.uid())
      on conflict (student_id, group_id) do update set start_month = excluded.start_month;
    end if;
  end if;

  select i.id, i.amount_due_dh,
         coalesce((select sum(p.amount_dh) from public.payments p where p.installment_id = i.id and p.voided_at is null), 0)
  into v_installment, v_due, v_paid
  from public.installments i
  where i.enrollment_id = v_new and i.period_month = v_month;

  insert into public.audit_log (actor_id, action, entity, entity_id, details)
  values (
    auth.uid(),
    'subject_added',
    'students',
    p_student_id,
    v_preview || jsonb_build_object('group_id', v_group, 'enrollment_id', v_new, 'installment_id', v_installment)
  );

  return v_preview || jsonb_build_object(
    'enrollment_id', v_new,
    'installment_id', v_installment,
    'installment_due', v_due,
    'installment_paid', v_paid
  );
end;
$$;

grant execute on function public.delete_student(uuid) to authenticated;
grant execute on function public.archive_student(uuid, date) to authenticated;
grant execute on function public.preview_add_subject(uuid, uuid, date) to authenticated;
grant execute on function public.add_subject(uuid, uuid, uuid, date) to authenticated;
grant execute on function public.casablanca_month() to authenticated;
grant select on public.scheduled_group_joins to authenticated;

notify pgrst, 'reload schema';
