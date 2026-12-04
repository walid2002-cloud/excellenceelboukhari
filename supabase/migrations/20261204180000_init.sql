-- Excellence Elboukhari — schéma initial
-- Tarifs de référence (décembre 2026), vérifiés sur les notes du centre.
-- Aucun élève fictif ici : le jeu d'essai est dans scripts/seed-demo.mjs.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------

create type public.app_role as enum ('admin', 'secretary', 'associate');
create type public.student_status as enum ('active', 'archived');
create type public.plan_kind as enum ('subject', 'pack');
create type public.payment_method as enum ('cash', 'transfer', 'check');
create type public.share_policy as enum (
  'on_enrollment',
  'on_any_payment',
  'on_full_payment',
  'prorata'
);

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null,
  role public.app_role not null,
  phone text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint profiles_name_not_blank check (char_length(btrim(full_name)) > 0)
);

create table public.levels (
  id uuid primary key,
  code text not null unique,
  name text not null,
  color text not null,
  sort_order integer not null unique
);

create table public.subjects (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  created_at timestamptz not null default now()
);

create table public.plans (
  id uuid primary key default gen_random_uuid(),
  level_id uuid not null references public.levels (id),
  name text not null,
  kind public.plan_kind not null,
  price_dh integer not null check (price_dh > 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (level_id, name)
);

create table public.plan_subjects (
  plan_id uuid not null references public.plans (id) on delete cascade,
  subject_id uuid not null references public.subjects (id),
  primary key (plan_id, subject_id)
);

create table public.teachers (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  phone text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint teachers_name_not_blank check (char_length(btrim(full_name)) > 0)
);

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  level_id uuid not null references public.levels (id),
  subject_id uuid not null references public.subjects (id),
  teacher_id uuid references public.teachers (id),
  weekday integer not null check (weekday between 1 and 7),
  start_time time not null,
  end_time time not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint groups_time_order check (end_time > start_time),
  constraint groups_name_not_blank check (char_length(btrim(name)) > 0)
);

create table public.students (
  id uuid primary key default gen_random_uuid(),
  first_name text not null,
  last_name text not null,
  photo_path text,
  level_id uuid not null references public.levels (id),
  parent_name text,
  parent_phone text,
  enrolled_on date not null default current_date,
  status public.student_status not null default 'active',
  notes text,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint students_name_not_blank check (
    char_length(btrim(first_name)) > 0 and char_length(btrim(last_name)) > 0
  )
);

create table public.enrollments (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students (id) on delete cascade,
  plan_id uuid not null references public.plans (id),
  monthly_amount_dh integer not null check (monthly_amount_dh > 0),
  start_month date not null,
  end_month date,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  constraint enrollments_month_start check (start_month = date_trunc('month', start_month)::date),
  constraint enrollments_month_end check (
    end_month is null or (
      end_month = date_trunc('month', end_month)::date and end_month >= start_month
    )
  )
);

create table public.group_members (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students (id) on delete cascade,
  group_id uuid not null references public.groups (id),
  joined_on date not null default current_date,
  left_on date,
  created_at timestamptz not null default now(),
  constraint group_members_dates check (left_on is null or left_on >= joined_on)
);

create unique index group_members_one_active
  on public.group_members (student_id, group_id)
  where left_on is null;

create table public.installments (
  id uuid primary key default gen_random_uuid(),
  enrollment_id uuid not null references public.enrollments (id) on delete cascade,
  student_id uuid not null references public.students (id) on delete cascade,
  period_month date not null,
  due_date date not null,
  amount_due_dh integer not null check (amount_due_dh > 0),
  created_at timestamptz not null default now(),
  unique (enrollment_id, period_month),
  constraint installments_month check (period_month = date_trunc('month', period_month)::date)
);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students (id),
  installment_id uuid not null references public.installments (id),
  amount_dh integer not null check (amount_dh > 0),
  method public.payment_method not null,
  paid_on date not null default current_date,
  receipt_number text not null unique,
  idempotency_key uuid not null unique,
  notes text,
  recorded_by uuid references public.profiles (id),
  voided_at timestamptz,
  void_reason text,
  voided_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);

create table public.payment_journal (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.payments (id),
  action text not null,
  amount_dh integer not null,
  reason text,
  actor_id uuid references public.profiles (id),
  created_at timestamptz not null default now()
);

create table public.receipt_counters (
  year integer primary key,
  last_value integer not null
);

create table public.share_rules (
  id uuid primary key default gen_random_uuid(),
  level_id uuid not null references public.levels (id),
  subject_id uuid not null references public.subjects (id),
  amount_dh integer check (amount_dh is null or amount_dh >= 0),
  configured boolean not null default false,
  unique (level_id, subject_id)
);

create table public.app_settings (
  id integer primary key default 1 check (id = 1),
  due_day integer not null default 5 check (due_day between 1 and 28),
  share_policy public.share_policy not null default 'on_full_payment',
  whatsapp text not null default '06 42 03 80 09'
);

create table public.teacher_payouts (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.teachers (id),
  period_month date not null,
  amount_dh integer not null check (amount_dh > 0),
  paid_on date not null default current_date,
  notes text,
  recorded_by uuid references public.profiles (id),
  idempotency_key uuid not null unique,
  voided_at timestamptz,
  void_reason text,
  voided_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  constraint payout_month check (period_month = date_trunc('month', period_month)::date)
);

create table public.audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid,
  action text not null,
  entity text not null,
  entity_id uuid,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index students_level_status_idx on public.students (level_id, status);
create index students_name_idx on public.students (last_name, first_name);
create index enrollments_student_idx on public.enrollments (student_id, start_month);
create index installments_student_period_idx on public.installments (student_id, period_month);
create index installments_due_idx on public.installments (due_date);
create index payments_installment_idx on public.payments (installment_id) where voided_at is null;
create index payments_paid_on_idx on public.payments (paid_on desc);
create index group_members_group_idx on public.group_members (group_id) where left_on is null;
create index payouts_teacher_month_idx on public.teacher_payouts (teacher_id, period_month);

-- ---------------------------------------------------------------------------
-- Rôle applicatif
-- ---------------------------------------------------------------------------

create or replace function public.current_app_role()
returns public.app_role
language sql
stable
security definer
set search_path = public
as $$
  select role
  from public.profiles
  where id = auth.uid()
    and active = true
$$;

create or replace function public.touch_student()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger students_touch
before update on public.students
for each row execute function public.touch_student();

create or replace function public.protect_last_admin()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if old.role = 'admin' and old.active
     and (new.role <> 'admin' or new.active = false) then
    if (
      select count(*)
      from public.profiles
      where role = 'admin' and active and id <> old.id
    ) = 0 then
      raise exception 'Le dernier administrateur ne peut pas être retiré';
    end if;
  end if;
  return new;
end;
$$;

create trigger profiles_protect_last_admin
before update on public.profiles
for each row execute function public.protect_last_admin();

-- Les montants déjà créés ne suivent pas le catalogue.
create or replace function public.lock_installment_amount()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.amount_due_dh is distinct from old.amount_due_dh
     and current_setting('app.allow_amount_rewrite', true) is distinct from 'on' then
    raise exception 'Les échéances déjà créées ne sont pas recalculées';
  end if;
  return new;
end;
$$;

create trigger installments_lock_amount
before update on public.installments
for each row execute function public.lock_installment_amount();

create or replace function public.lock_enrollment_amount()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.monthly_amount_dh is distinct from old.monthly_amount_dh
     and current_setting('app.allow_amount_rewrite', true) is distinct from 'on' then
    raise exception 'Le montant figé de l''inscription ne change pas avec le catalogue';
  end if;
  return new;
end;
$$;

create trigger enrollments_lock_amount
before update on public.enrollments
for each row execute function public.lock_enrollment_amount();

create or replace function public.lock_payment_row()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.amount_dh is distinct from old.amount_dh
     or new.installment_id is distinct from old.installment_id
     or new.receipt_number is distinct from old.receipt_number
     or new.idempotency_key is distinct from old.idempotency_key
     or new.student_id is distinct from old.student_id then
    raise exception 'Un encaissement enregistré ne se modifie pas';
  end if;
  if new.voided_at is distinct from old.voided_at
     and current_setting('app.allow_void', true) is distinct from 'on' then
    raise exception 'L''annulation passe par le journal des corrections';
  end if;
  return new;
end;
$$;

create trigger payments_lock
before update on public.payments
for each row execute function public.lock_payment_row();

create or replace function public.lock_payout_row()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.amount_dh is distinct from old.amount_dh
     or new.teacher_id is distinct from old.teacher_id
     or new.period_month is distinct from old.period_month
     or new.idempotency_key is distinct from old.idempotency_key then
    raise exception 'Un versement enregistré ne se modifie pas';
  end if;
  if new.voided_at is distinct from old.voided_at
     and current_setting('app.allow_void', true) is distinct from 'on' then
    raise exception 'L''annulation passe par le journal des corrections';
  end if;
  return new;
end;
$$;

create trigger payouts_lock
before update on public.teacher_payouts
for each row execute function public.lock_payout_row();

-- ---------------------------------------------------------------------------
-- Numéros de reçu
-- ---------------------------------------------------------------------------

create or replace function public.next_receipt_number(p_year integer)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v integer;
begin
  insert into public.receipt_counters as c (year, last_value)
  values (p_year, 1)
  on conflict (year) do update
    set last_value = c.last_value + 1
  returning last_value into v;
  return 'REC-' || p_year::text || '-' || lpad(v::text, 5, '0');
end;
$$;

-- ---------------------------------------------------------------------------
-- Échéances
-- ---------------------------------------------------------------------------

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
  return v_inserted;
end;
$$;

-- ---------------------------------------------------------------------------
-- Élèves et formules
-- ---------------------------------------------------------------------------

create or replace function public.assert_plan_set(p_level_id uuid, p_plan_ids uuid[])
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
  v_packs integer;
  v_subjects integer;
  v_distinct_subjects integer;
begin
  if p_plan_ids is null or cardinality(p_plan_ids) = 0 then
    raise exception 'Choisissez une matière ou un pack';
  end if;

  select count(*) into v_count
  from public.plans p
  where p.id = any (p_plan_ids)
    and p.active
    and p.level_id = p_level_id;

  if v_count <> cardinality(p_plan_ids) then
    raise exception 'La formule ne correspond pas au niveau, ou elle est inactive';
  end if;

  select
    count(*) filter (where kind = 'pack'),
    count(*) filter (where kind = 'subject')
  into v_packs, v_subjects
  from public.plans
  where id = any (p_plan_ids);

  if v_packs > 1 or (v_packs = 1 and v_subjects > 0) then
    raise exception 'Un pack ne se combine pas avec une autre formule';
  end if;

  select count(*) into v_distinct_subjects
  from (
    select subject_id
    from public.plan_subjects
    where plan_id = any (p_plan_ids)
    group by subject_id
    having count(*) > 1
  ) d;

  if v_distinct_subjects > 0 then
    raise exception 'La même matière est présente deux fois dans la formule';
  end if;
end;
$$;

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
  v_month date;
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
  v_month := date_trunc('month', coalesce(p_enrolled_on, current_date))::date;

  insert into public.students (
    first_name, last_name, level_id, parent_name, parent_phone,
    enrolled_on, notes, created_by
  ) values (
    btrim(p_first_name),
    btrim(p_last_name),
    p_level_id,
    nullif(btrim(coalesce(p_parent_name, '')), ''),
    nullif(btrim(coalesce(p_parent_phone, '')), ''),
    coalesce(p_enrolled_on, current_date),
    nullif(btrim(coalesce(p_notes, '')), ''),
    auth.uid()
  ) returning id into v_id;

  insert into public.enrollments (
    student_id, plan_id, monthly_amount_dh, start_month, created_by
  )
  select v_id, p.id, p.price_dh, v_month, auth.uid()
  from public.plans p
  where p.id = any (p_plan_ids);

  perform public.ensure_installments(greatest(current_date, coalesce(p_enrolled_on, current_date)));

  insert into public.audit_log (actor_id, action, entity, entity_id, details)
  values (
    auth.uid(),
    'student_created',
    'students',
    v_id,
    jsonb_build_object('plan_ids', p_plan_ids, 'start_month', v_month)
  );

  return v_id;
end;
$$;

create or replace function public.update_student(
  p_student_id uuid,
  p_first_name text,
  p_last_name text,
  p_parent_name text,
  p_parent_phone text,
  p_notes text,
  p_status public.student_status
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role public.app_role;
  v_current public.student_status;
begin
  v_role := public.current_app_role();
  if v_role is null or v_role not in ('admin', 'secretary') then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;

  select status into v_current from public.students where id = p_student_id;
  if not found then
    raise exception 'Élève introuvable';
  end if;

  update public.students
  set
    first_name = btrim(p_first_name),
    last_name = btrim(p_last_name),
    parent_name = nullif(btrim(coalesce(p_parent_name, '')), ''),
    parent_phone = nullif(btrim(coalesce(p_parent_phone, '')), ''),
    notes = nullif(btrim(coalesce(p_notes, '')), ''),
    status = p_status
  where id = p_student_id;

  if p_status = 'archived' and v_current = 'active' then
    update public.enrollments
    set end_month = greatest(start_month, date_trunc('month', current_date)::date)
    where student_id = p_student_id
      and end_month is null;
    update public.group_members
    set left_on = current_date
    where student_id = p_student_id
      and left_on is null;
  end if;

  insert into public.audit_log (actor_id, action, entity, entity_id, details)
  values (
    auth.uid(),
    'student_updated',
    'students',
    p_student_id,
    jsonb_build_object('status', p_status)
  );
end;
$$;

create or replace function public.set_photo_path(p_student_id uuid, p_path text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.current_app_role() is null
     or public.current_app_role() not in ('admin', 'secretary') then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  if p_path is not null and p_path !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|jpeg|png|webp)$' then
    raise exception 'Chemin de photo refusé';
  end if;
  update public.students set photo_path = p_path where id = p_student_id;
  if not found then
    raise exception 'Élève introuvable';
  end if;
end;
$$;

create or replace function public.set_formula(
  p_student_id uuid,
  p_plan_ids uuid[],
  p_mode text
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role public.app_role;
  v_level uuid;
  v_enrolled date;
  v_current date;
  v_next date;
  v_paid integer;
  v_started date;
begin
  v_role := public.current_app_role();
  if v_role is null or v_role not in ('admin', 'secretary') then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  if p_mode = 'correct_unpaid_current' and v_role <> 'admin' then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  if p_mode not in ('next_month', 'correct_unpaid_current') then
    raise exception 'Mode de changement inconnu';
  end if;

  select level_id, enrolled_on into v_level, v_enrolled
  from public.students where id = p_student_id and status = 'active';
  if not found then
    raise exception 'Élève introuvable ou archivé';
  end if;

  perform public.assert_plan_set(v_level, p_plan_ids);
  v_current := date_trunc('month', current_date)::date;
  v_next := (v_current + interval '1 month')::date;

  if p_mode = 'next_month' then
    update public.enrollments
    set end_month = greatest(start_month, v_current)
    where student_id = p_student_id
      and end_month is null
      and start_month <= v_current;
    delete from public.enrollments
    where student_id = p_student_id
      and end_month is null
      and start_month > v_current;
    insert into public.enrollments (
      student_id, plan_id, monthly_amount_dh, start_month, created_by
    )
    select p_student_id, p.id, p.price_dh, v_next, auth.uid()
    from public.plans p
    where p.id = any (p_plan_ids);
  else
    select count(*) into v_paid
    from public.payments p
    join public.installments i on i.id = p.installment_id
    where i.student_id = p_student_id
      and i.period_month = v_current;
    if v_paid > 0 then
      raise exception 'Des encaissements existent déjà pour ce mois. La nouvelle formule part du mois prochain.';
    end if;

    select min(start_month) into v_started
    from public.enrollments
    where student_id = p_student_id and end_month is null;
    if v_started is not null and v_started < v_current then
      raise exception 'Cette inscription a des mois précédents. Utilisez le changement au mois prochain.';
    end if;

    delete from public.installments
    where student_id = p_student_id and period_month = v_current;
    delete from public.enrollments
    where student_id = p_student_id and start_month = v_current and end_month is null;

    insert into public.enrollments (
      student_id, plan_id, monthly_amount_dh, start_month, created_by
    )
    select p_student_id, p.id, p.price_dh, v_current, auth.uid()
    from public.plans p
    where p.id = any (p_plan_ids);

    perform public.ensure_installments(current_date);
  end if;

  insert into public.audit_log (actor_id, action, entity, entity_id, details)
  values (
    auth.uid(),
    'formula_changed',
    'students',
    p_student_id,
    jsonb_build_object('mode', p_mode, 'plan_ids', p_plan_ids)
  );
end;
$$;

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
      and e.start_month <= date_trunc('month', current_date)::date
      and (e.end_month is null or e.end_month >= date_trunc('month', current_date)::date)
  ) into v_covered;
  if not v_covered then
    raise exception 'L''élève n''est pas inscrit à la matière de ce groupe';
  end if;

  update public.group_members gm
  set left_on = current_date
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
    values (p_student_id, p_group_id, current_date);
  end if;
end;
$$;

create or replace function public.leave_group(p_student_id uuid, p_group_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.current_app_role() is null
     or public.current_app_role() not in ('admin', 'secretary') then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  update public.group_members
  set left_on = current_date
  where student_id = p_student_id and group_id = p_group_id and left_on is null;
end;
$$;

-- ---------------------------------------------------------------------------
-- Encaissements
-- ---------------------------------------------------------------------------

create or replace function public.record_payment(
  p_installment_id uuid,
  p_amount integer,
  p_method public.payment_method,
  p_paid_on date,
  p_notes text,
  p_idempotency_key uuid
) returns public.payments
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role public.app_role;
  v_inst public.installments;
  v_paid integer;
  v_existing public.payments;
  v_row public.payments;
begin
  v_role := public.current_app_role();
  if v_role is null or v_role not in ('admin', 'secretary') then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  if p_idempotency_key is null then
    raise exception 'Clé d''opération manquante';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Le montant doit être supérieur à zéro';
  end if;
  if p_paid_on is not null and p_paid_on > current_date then
    raise exception 'La date d''encaissement ne peut pas être dans le futur';
  end if;

  select * into v_existing
  from public.payments
  where idempotency_key = p_idempotency_key;
  if found then
    return v_existing;
  end if;

  select * into v_inst
  from public.installments
  where id = p_installment_id
  for update;
  if not found then
    raise exception 'Échéance introuvable';
  end if;

  select coalesce(sum(amount_dh), 0) into v_paid
  from public.payments
  where installment_id = p_installment_id and voided_at is null;

  if p_amount > v_inst.amount_due_dh - v_paid then
    raise exception 'Le montant dépasse le reste à payer';
  end if;

  insert into public.payments (
    student_id, installment_id, amount_dh, method, paid_on,
    receipt_number, idempotency_key, notes, recorded_by
  ) values (
    v_inst.student_id,
    p_installment_id,
    p_amount,
    p_method,
    coalesce(p_paid_on, current_date),
    public.next_receipt_number(extract(year from coalesce(p_paid_on, current_date))::int),
    p_idempotency_key,
    nullif(btrim(coalesce(p_notes, '')), ''),
    auth.uid()
  ) returning * into v_row;

  insert into public.payment_journal (payment_id, action, amount_dh, actor_id)
  values (v_row.id, 'created', p_amount, auth.uid());

  insert into public.audit_log (actor_id, action, entity, entity_id, details)
  values (
    auth.uid(),
    'payment_recorded',
    'payments',
    v_row.id,
    jsonb_build_object(
      'amount_dh', p_amount,
      'receipt_number', v_row.receipt_number,
      'installment_id', p_installment_id
    )
  );

  return v_row;
exception
  when unique_violation then
    select * into v_existing
    from public.payments
    where idempotency_key = p_idempotency_key;
    if found then
      return v_existing;
    end if;
    raise;
end;
$$;

create or replace function public.void_payment(p_payment_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.payments;
begin
  if public.current_app_role() is distinct from 'admin' then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'Indiquez le motif de la correction';
  end if;

  select * into v_row from public.payments where id = p_payment_id for update;
  if not found then
    raise exception 'Encaissement introuvable';
  end if;
  if v_row.voided_at is not null then
    raise exception 'Cet encaissement est déjà annulé';
  end if;

  perform set_config('app.allow_void', 'on', true);
  update public.payments
  set voided_at = now(), void_reason = btrim(p_reason), voided_by = auth.uid()
  where id = p_payment_id;

  insert into public.payment_journal (payment_id, action, amount_dh, reason, actor_id)
  values (p_payment_id, 'voided', v_row.amount_dh, btrim(p_reason), auth.uid());

  insert into public.audit_log (actor_id, action, entity, entity_id, details)
  values (
    auth.uid(),
    'payment_voided',
    'payments',
    p_payment_id,
    jsonb_build_object('reason', btrim(p_reason), 'amount_dh', v_row.amount_dh)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Professeurs : versements
-- ---------------------------------------------------------------------------

create or replace function public.record_payout(
  p_teacher_id uuid,
  p_period_month date,
  p_amount integer,
  p_paid_on date,
  p_notes text,
  p_idempotency_key uuid
) returns public.teacher_payouts
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing public.teacher_payouts;
  v_row public.teacher_payouts;
  v_month date;
begin
  if public.current_app_role() is distinct from 'admin' then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Le montant doit être supérieur à zéro';
  end if;
  if p_idempotency_key is null then
    raise exception 'Clé d''opération manquante';
  end if;

  select * into v_existing from public.teacher_payouts
  where idempotency_key = p_idempotency_key;
  if found then
    return v_existing;
  end if;

  if not exists (select 1 from public.teachers where id = p_teacher_id) then
    raise exception 'Professeur introuvable';
  end if;

  v_month := date_trunc('month', p_period_month)::date;
  insert into public.teacher_payouts (
    teacher_id, period_month, amount_dh, paid_on, notes, recorded_by, idempotency_key
  ) values (
    p_teacher_id,
    v_month,
    p_amount,
    coalesce(p_paid_on, current_date),
    nullif(btrim(coalesce(p_notes, '')), ''),
    auth.uid(),
    p_idempotency_key
  ) returning * into v_row;

  insert into public.audit_log (actor_id, action, entity, entity_id, details)
  values (
    auth.uid(),
    'payout_recorded',
    'teacher_payouts',
    v_row.id,
    jsonb_build_object('amount_dh', p_amount, 'period_month', v_month, 'teacher_id', p_teacher_id)
  );
  return v_row;
exception
  when unique_violation then
    select * into v_existing from public.teacher_payouts
    where idempotency_key = p_idempotency_key;
    if found then
      return v_existing;
    end if;
    raise;
end;
$$;

create or replace function public.void_payout(p_payout_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.current_app_role() is distinct from 'admin' then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'Indiquez le motif de la correction';
  end if;
  perform set_config('app.allow_void', 'on', true);
  update public.teacher_payouts
  set voided_at = now(), void_reason = btrim(p_reason), voided_by = auth.uid()
  where id = p_payout_id and voided_at is null;
  if not found then
    raise exception 'Versement introuvable ou déjà annulé';
  end if;
  insert into public.audit_log (actor_id, action, entity, entity_id, details)
  values (
    auth.uid(),
    'payout_voided',
    'teacher_payouts',
    p_payout_id,
    jsonb_build_object('reason', btrim(p_reason))
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Tarifs, parts, réglages
-- ---------------------------------------------------------------------------

create or replace function public.create_plan(
  p_level_id uuid,
  p_name text,
  p_kind public.plan_kind,
  p_price integer,
  p_subject_ids uuid[]
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if public.current_app_role() is distinct from 'admin' then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  if p_price is null or p_price <= 0 then
    raise exception 'Indiquez un prix en dirhams';
  end if;
  if p_subject_ids is null or cardinality(p_subject_ids) = 0 then
    raise exception 'Associez au moins une matière';
  end if;
  if p_kind = 'subject' and cardinality(p_subject_ids) <> 1 then
    raise exception 'Une matière au détail ne contient qu''une matière';
  end if;
  if char_length(btrim(coalesce(p_name, ''))) = 0 then
    raise exception 'Nommez la formule';
  end if;

  insert into public.plans (level_id, name, kind, price_dh)
  values (p_level_id, btrim(p_name), p_kind, p_price)
  returning id into v_id;

  insert into public.plan_subjects (plan_id, subject_id)
  select v_id, s.id
  from public.subjects s
  where s.id = any (p_subject_ids);

  if (select count(*) from public.plan_subjects where plan_id = v_id) <> cardinality(p_subject_ids) then
    raise exception 'Une matière est inconnue';
  end if;

  insert into public.share_rules (level_id, subject_id, configured)
  select p_level_id, subject_id, false
  from public.plan_subjects
  where plan_id = v_id
  on conflict (level_id, subject_id) do nothing;

  insert into public.audit_log (actor_id, action, entity, entity_id, details)
  values (
    auth.uid(),
    'plan_created',
    'plans',
    v_id,
    jsonb_build_object('price_dh', p_price, 'name', btrim(p_name))
  );
  return v_id;
end;
$$;

create or replace function public.update_plan_price(p_plan_id uuid, p_price integer, p_active boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old integer;
begin
  if public.current_app_role() is distinct from 'admin' then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  if p_price is null or p_price <= 0 then
    raise exception 'Indiquez un prix en dirhams';
  end if;
  select price_dh into v_old from public.plans where id = p_plan_id;
  if not found then
    raise exception 'Formule introuvable';
  end if;
  update public.plans
  set price_dh = p_price, active = p_active
  where id = p_plan_id;
  insert into public.audit_log (actor_id, action, entity, entity_id, details)
  values (
    auth.uid(),
    'plan_updated',
    'plans',
    p_plan_id,
    jsonb_build_object('previous_price_dh', v_old, 'price_dh', p_price, 'active', p_active)
  );
end;
$$;

create or replace function public.create_subject(p_code text, p_name text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if public.current_app_role() is distinct from 'admin' then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  insert into public.subjects (code, name)
  values (upper(btrim(p_code)), btrim(p_name))
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.save_share_rule(
  p_level_id uuid,
  p_subject_id uuid,
  p_amount integer,
  p_configured boolean
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.current_app_role() is distinct from 'admin' then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  if p_configured and (p_amount is null or p_amount < 0) then
    raise exception 'Indiquez le montant de la part';
  end if;
  insert into public.share_rules (level_id, subject_id, amount_dh, configured)
  values (
    p_level_id,
    p_subject_id,
    case when p_configured then p_amount else null end,
    p_configured
  )
  on conflict (level_id, subject_id) do update
    set amount_dh = excluded.amount_dh,
        configured = excluded.configured;
  insert into public.audit_log (actor_id, action, entity, entity_id, details)
  values (
    auth.uid(),
    'share_rule_saved',
    'share_rules',
    p_level_id,
    jsonb_build_object(
      'subject_id', p_subject_id,
      'amount_dh', p_amount,
      'configured', p_configured
    )
  );
end;
$$;

create or replace function public.save_settings(
  p_due_day integer,
  p_policy public.share_policy,
  p_whatsapp text
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.current_app_role() is distinct from 'admin' then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  if p_due_day < 1 or p_due_day > 28 then
    raise exception 'Le jour d''échéance doit être compris entre 1 et 28';
  end if;
  update public.app_settings
  set due_day = p_due_day,
      share_policy = p_policy,
      whatsapp = coalesce(nullif(btrim(p_whatsapp), ''), whatsapp)
  where id = 1;
  insert into public.audit_log (actor_id, action, entity, entity_id, details)
  values (
    auth.uid(),
    'settings_saved',
    'app_settings',
    null,
    jsonb_build_object('due_day', p_due_day, 'share_policy', p_policy)
  );
end;
$$;

create or replace function public.admin_event(
  p_action text,
  p_entity text,
  p_entity_id uuid,
  p_details jsonb
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.current_app_role() is distinct from 'admin' then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  insert into public.audit_log (actor_id, action, entity, entity_id, details)
  values (auth.uid(), p_action, p_entity, p_entity_id, coalesce(p_details, '{}'::jsonb));
end;
$$;

-- ---------------------------------------------------------------------------
-- Référence : niveaux, matières, tarifs, parts
-- ---------------------------------------------------------------------------

insert into public.levels (id, code, name, color, sort_order) values
  ('10000000-0000-4000-8000-000000000001', '3AC', '3e année collège', '#FDB944', 1),
  ('10000000-0000-4000-8000-000000000002', 'TCS', 'Tronc Commun Sciences', '#2BC4A0', 2),
  ('10000000-0000-4000-8000-000000000003', '1BAC', '1re année bac', '#524EFD', 3),
  ('10000000-0000-4000-8000-000000000004', '2BAC', '2e année bac', '#FC3A72', 4);

insert into public.subjects (id, code, name) values
  ('20000000-0000-4000-8000-000000000001', 'MATH', 'Mathématiques'),
  ('20000000-0000-4000-8000-000000000002', 'PC', 'Physique-Chimie'),
  ('20000000-0000-4000-8000-000000000003', 'FR', 'Français'),
  ('20000000-0000-4000-8000-000000000004', 'SVT', 'SVT'),
  ('20000000-0000-4000-8000-000000000005', 'HG', 'Histoire-Géographie'),
  ('20000000-0000-4000-8000-000000000006', 'EI', 'Éducation islamique');

insert into public.plans (id, level_id, name, kind, price_dh) values
  ('30000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'Mathématiques', 'subject', 150),
  ('30000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', 'Physique-Chimie', 'subject', 150),
  ('30000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001', 'Français', 'subject', 150),
  ('30000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000001', 'SVT', 'subject', 150),
  ('30000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000001', 'Pack 4 matières', 'pack', 500),
  ('30000000-0000-4000-8000-000000000011', '10000000-0000-4000-8000-000000000003', 'Français', 'subject', 300),
  ('30000000-0000-4000-8000-000000000012', '10000000-0000-4000-8000-000000000003', 'Mathématiques', 'subject', 250),
  ('30000000-0000-4000-8000-000000000013', '10000000-0000-4000-8000-000000000003', 'Physique-Chimie', 'subject', 200),
  ('30000000-0000-4000-8000-000000000014', '10000000-0000-4000-8000-000000000003', 'Histoire-Géographie', 'subject', 150),
  ('30000000-0000-4000-8000-000000000015', '10000000-0000-4000-8000-000000000003', 'Éducation islamique', 'subject', 150),
  ('30000000-0000-4000-8000-000000000016', '10000000-0000-4000-8000-000000000003', 'Pack Français + Maths + Physique-Chimie', 'pack', 700),
  ('30000000-0000-4000-8000-000000000017', '10000000-0000-4000-8000-000000000003', 'Pack Français + Histoire-Géographie + Éducation islamique', 'pack', 600),
  ('30000000-0000-4000-8000-000000000018', '10000000-0000-4000-8000-000000000003', 'Pack 5 matières', 'pack', 1000),
  ('30000000-0000-4000-8000-000000000021', '10000000-0000-4000-8000-000000000004', 'Mathématiques', 'subject', 250),
  ('30000000-0000-4000-8000-000000000022', '10000000-0000-4000-8000-000000000004', 'Physique-Chimie', 'subject', 250),
  ('30000000-0000-4000-8000-000000000023', '10000000-0000-4000-8000-000000000004', 'SVT', 'subject', 250),
  ('30000000-0000-4000-8000-000000000024', '10000000-0000-4000-8000-000000000004', 'Maths + Physique-Chimie', 'pack', 500),
  ('30000000-0000-4000-8000-000000000025', '10000000-0000-4000-8000-000000000004', 'Maths + SVT', 'pack', 500),
  ('30000000-0000-4000-8000-000000000026', '10000000-0000-4000-8000-000000000004', 'Physique-Chimie + SVT', 'pack', 500),
  ('30000000-0000-4000-8000-000000000027', '10000000-0000-4000-8000-000000000004', 'Pack 3 matières', 'pack', 700);

insert into public.plan_subjects (plan_id, subject_id) values
  ('30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001'),
  ('30000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002'),
  ('30000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000003'),
  ('30000000-0000-4000-8000-000000000004', '20000000-0000-4000-8000-000000000004'),
  ('30000000-0000-4000-8000-000000000005', '20000000-0000-4000-8000-000000000001'),
  ('30000000-0000-4000-8000-000000000005', '20000000-0000-4000-8000-000000000002'),
  ('30000000-0000-4000-8000-000000000005', '20000000-0000-4000-8000-000000000003'),
  ('30000000-0000-4000-8000-000000000005', '20000000-0000-4000-8000-000000000004'),
  ('30000000-0000-4000-8000-000000000011', '20000000-0000-4000-8000-000000000003'),
  ('30000000-0000-4000-8000-000000000012', '20000000-0000-4000-8000-000000000001'),
  ('30000000-0000-4000-8000-000000000013', '20000000-0000-4000-8000-000000000002'),
  ('30000000-0000-4000-8000-000000000014', '20000000-0000-4000-8000-000000000005'),
  ('30000000-0000-4000-8000-000000000015', '20000000-0000-4000-8000-000000000006'),
  ('30000000-0000-4000-8000-000000000016', '20000000-0000-4000-8000-000000000003'),
  ('30000000-0000-4000-8000-000000000016', '20000000-0000-4000-8000-000000000001'),
  ('30000000-0000-4000-8000-000000000016', '20000000-0000-4000-8000-000000000002'),
  ('30000000-0000-4000-8000-000000000017', '20000000-0000-4000-8000-000000000003'),
  ('30000000-0000-4000-8000-000000000017', '20000000-0000-4000-8000-000000000005'),
  ('30000000-0000-4000-8000-000000000017', '20000000-0000-4000-8000-000000000006'),
  ('30000000-0000-4000-8000-000000000018', '20000000-0000-4000-8000-000000000003'),
  ('30000000-0000-4000-8000-000000000018', '20000000-0000-4000-8000-000000000001'),
  ('30000000-0000-4000-8000-000000000018', '20000000-0000-4000-8000-000000000002'),
  ('30000000-0000-4000-8000-000000000018', '20000000-0000-4000-8000-000000000005'),
  ('30000000-0000-4000-8000-000000000018', '20000000-0000-4000-8000-000000000006'),
  ('30000000-0000-4000-8000-000000000021', '20000000-0000-4000-8000-000000000001'),
  ('30000000-0000-4000-8000-000000000022', '20000000-0000-4000-8000-000000000002'),
  ('30000000-0000-4000-8000-000000000023', '20000000-0000-4000-8000-000000000004'),
  ('30000000-0000-4000-8000-000000000024', '20000000-0000-4000-8000-000000000001'),
  ('30000000-0000-4000-8000-000000000024', '20000000-0000-4000-8000-000000000002'),
  ('30000000-0000-4000-8000-000000000025', '20000000-0000-4000-8000-000000000001'),
  ('30000000-0000-4000-8000-000000000025', '20000000-0000-4000-8000-000000000004'),
  ('30000000-0000-4000-8000-000000000026', '20000000-0000-4000-8000-000000000002'),
  ('30000000-0000-4000-8000-000000000026', '20000000-0000-4000-8000-000000000004'),
  ('30000000-0000-4000-8000-000000000027', '20000000-0000-4000-8000-000000000001'),
  ('30000000-0000-4000-8000-000000000027', '20000000-0000-4000-8000-000000000002'),
  ('30000000-0000-4000-8000-000000000027', '20000000-0000-4000-8000-000000000004');

-- 2BAC : 150 DH par professeur et par élève inscrit à sa matière, avec ou sans pack.
-- Les autres niveaux restent à renseigner.
insert into public.share_rules (level_id, subject_id, amount_dh, configured) values
  ('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', null, false),
  ('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000002', null, false),
  ('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000003', null, false),
  ('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000004', null, false),
  ('10000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000001', null, false),
  ('10000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000002', null, false),
  ('10000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000003', null, false),
  ('10000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000005', null, false),
  ('10000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000006', null, false),
  ('10000000-0000-4000-8000-000000000004', '20000000-0000-4000-8000-000000000001', 150, true),
  ('10000000-0000-4000-8000-000000000004', '20000000-0000-4000-8000-000000000002', 150, true),
  ('10000000-0000-4000-8000-000000000004', '20000000-0000-4000-8000-000000000004', 150, true);

insert into public.app_settings (id, due_day, share_policy, whatsapp)
values (1, 5, 'on_full_payment', '06 42 03 80 09');

-- ---------------------------------------------------------------------------
-- Vue limitée pour l'associé : pas de téléphone, pas de photo
-- security_invoker = false : la vue filtre le rôle elle-même et ne suit pas
-- la RLS de students, qui refuse l'associé.
-- ---------------------------------------------------------------------------

create view public.student_names
with (security_invoker = false) as
select id, first_name, last_name, level_id, status, enrolled_on
from public.students
where public.current_app_role() in ('admin', 'secretary', 'associate');

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.levels enable row level security;
alter table public.subjects enable row level security;
alter table public.plans enable row level security;
alter table public.plan_subjects enable row level security;
alter table public.teachers enable row level security;
alter table public.groups enable row level security;
alter table public.students enable row level security;
alter table public.enrollments enable row level security;
alter table public.group_members enable row level security;
alter table public.installments enable row level security;
alter table public.payments enable row level security;
alter table public.payment_journal enable row level security;
alter table public.receipt_counters enable row level security;
alter table public.share_rules enable row level security;
alter table public.app_settings enable row level security;
alter table public.teacher_payouts enable row level security;
alter table public.audit_log enable row level security;

create policy profiles_select on public.profiles
for select to authenticated
using (id = auth.uid() or public.current_app_role() = 'admin');

create policy profiles_update on public.profiles
for update to authenticated
using (public.current_app_role() = 'admin')
with check (public.current_app_role() = 'admin');

create policy levels_select on public.levels
for select to authenticated
using (public.current_app_role() is not null);

create policy subjects_select on public.subjects
for select to authenticated
using (public.current_app_role() is not null);

create policy plans_select on public.plans
for select to authenticated
using (public.current_app_role() is not null);

create policy plan_subjects_select on public.plan_subjects
for select to authenticated
using (public.current_app_role() is not null);

create policy teachers_select on public.teachers
for select to authenticated
using (public.current_app_role() is not null);

create policy teachers_write on public.teachers
for all to authenticated
using (public.current_app_role() = 'admin')
with check (public.current_app_role() = 'admin');

create policy groups_select on public.groups
for select to authenticated
using (public.current_app_role() is not null);

create policy groups_write on public.groups
for all to authenticated
using (public.current_app_role() = 'admin')
with check (public.current_app_role() = 'admin');

create policy students_staff on public.students
for select to authenticated
using (public.current_app_role() in ('admin', 'secretary'));

create policy enrollments_select on public.enrollments
for select to authenticated
using (public.current_app_role() is not null);

create policy members_select on public.group_members
for select to authenticated
using (public.current_app_role() is not null);

create policy installments_select on public.installments
for select to authenticated
using (public.current_app_role() is not null);

create policy payments_select on public.payments
for select to authenticated
using (public.current_app_role() is not null);

create policy journal_staff on public.payment_journal
for select to authenticated
using (public.current_app_role() in ('admin', 'secretary'));

create policy share_rules_read on public.share_rules
for select to authenticated
using (public.current_app_role() in ('admin', 'associate'));

create policy settings_read on public.app_settings
for select to authenticated
using (public.current_app_role() is not null);

create policy payouts_read on public.teacher_payouts
for select to authenticated
using (public.current_app_role() in ('admin', 'associate'));

create policy audit_admin on public.audit_log
for select to authenticated
using (public.current_app_role() = 'admin');

-- Aucune politique d'insertion sur les tables financières :
-- record_payment, void_payment, create_student, etc. sont security definer.

-- ---------------------------------------------------------------------------
-- Photos privées
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'student-photos',
  'student-photos',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create policy student_photos_read on storage.objects
for select to authenticated
using (
  bucket_id = 'student-photos'
  and public.current_app_role() in ('admin', 'secretary')
);

create policy student_photos_insert on storage.objects
for insert to authenticated
with check (
  bucket_id = 'student-photos'
  and public.current_app_role() in ('admin', 'secretary')
  and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
);

create policy student_photos_update on storage.objects
for update to authenticated
using (
  bucket_id = 'student-photos'
  and public.current_app_role() in ('admin', 'secretary')
)
with check (
  bucket_id = 'student-photos'
  and public.current_app_role() in ('admin', 'secretary')
);

create policy student_photos_delete on storage.objects
for delete to authenticated
using (
  bucket_id = 'student-photos'
  and public.current_app_role() in ('admin', 'secretary')
);

-- ---------------------------------------------------------------------------
-- Droits
-- ---------------------------------------------------------------------------

revoke all on all tables in schema public from public, anon;
revoke all on public.student_names from public, anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant select on public.student_names to authenticated;
revoke all on public.receipt_counters from authenticated;
grant select on public.receipt_counters to authenticated;

revoke all on all functions in schema public from public, anon, authenticated;

grant execute on function public.current_app_role() to authenticated;
grant execute on function public.ensure_installments(date) to authenticated;
grant execute on function public.create_student(text, text, uuid, text, text, date, text, uuid[]) to authenticated;
grant execute on function public.update_student(uuid, text, text, text, text, text, public.student_status) to authenticated;
grant execute on function public.set_photo_path(uuid, text) to authenticated;
grant execute on function public.set_formula(uuid, uuid[], text) to authenticated;
grant execute on function public.assign_group(uuid, uuid) to authenticated;
grant execute on function public.leave_group(uuid, uuid) to authenticated;
grant execute on function public.record_payment(uuid, integer, public.payment_method, date, text, uuid) to authenticated;
grant execute on function public.void_payment(uuid, text) to authenticated;
grant execute on function public.record_payout(uuid, date, integer, date, text, uuid) to authenticated;
grant execute on function public.void_payout(uuid, text) to authenticated;
grant execute on function public.create_plan(uuid, text, public.plan_kind, integer, uuid[]) to authenticated;
grant execute on function public.update_plan_price(uuid, integer, boolean) to authenticated;
grant execute on function public.create_subject(text, text) to authenticated;
grant execute on function public.save_share_rule(uuid, uuid, integer, boolean) to authenticated;
grant execute on function public.save_settings(integer, public.share_policy, text) to authenticated;
grant execute on function public.admin_event(text, text, uuid, jsonb) to authenticated;
create or replace function public.profile_name(p_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case
    when public.current_app_role() in ('admin', 'secretary')
    then (select full_name from public.profiles where id = p_id)
    else null
  end
$$;

revoke all on function public.profile_name(uuid) from public, anon;
grant execute on function public.profile_name(uuid) to authenticated;
grant execute on function public.next_receipt_number(integer) to service_role;
