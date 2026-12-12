-- ---------------------------------------------------------------------------
-- Absences et suivi des profs
-- À exécuter dans le SQL Editor de Supabase (une seule fois).
-- ---------------------------------------------------------------------------

-- 1) Nouveau rôle « absences » (personne qui ne voit que les absences et les numéros).
alter type public.app_role add value if not exists 'absences';

-- Les politiques ci-dessous comparent le rôle en texte pour éviter d'utiliser
-- la nouvelle valeur d'enum dans la même transaction que son ajout.

-- 1 bis) Téléphone de l'élève (en plus du téléphone parent).
alter table public.students add column if not exists student_phone text;

-- 2) Absences par séance (date + groupe + élève).
create table if not exists public.absences (
  id uuid primary key default gen_random_uuid(),
  session_date date not null,
  student_id uuid not null references public.students (id) on delete cascade,
  group_id uuid not null references public.groups (id) on delete cascade,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  constraint absences_unique_session unique (session_date, student_id, group_id)
);

alter table public.absences enable row level security;

create policy absences_select on public.absences
for select to authenticated
using (public.current_app_role()::text in ('admin', 'secretary', 'absences'));

create policy absences_insert on public.absences
for insert to authenticated
with check (
  public.current_app_role()::text in ('admin', 'secretary', 'absences')
  and created_by = auth.uid()
);

-- Suppression : la Direction supprime tout ; secrétariat et Absences seulement leurs saisies du jour.
create policy absences_delete on public.absences
for delete to authenticated
using (
  public.current_app_role()::text = 'admin'
  or (
    public.current_app_role()::text in ('secretary', 'absences')
    and created_by = auth.uid()
    and session_date = (now() at time zone 'Africa/Casablanca')::date
  )
);

-- 3) Caisse du jour : fonctionnalité annulée, on retire la table si elle existe déjà.
drop function if exists public.cash_entries_guard();
drop table if exists public.cash_entries cascade;

-- 4a) Montant dû et payé d'un élève pour un mois : même règle que la fiche élève.
--     Le dû des échéances est plafonné au montant des inscriptions actives ce mois-là
--     (les anciennes échéances de tests ne comptent pas). Les paiements annulés sont ignorés.
create or replace function public.student_month_money(p_student_id uuid, p_month date)
returns table (due_dh integer, paid_dh integer)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_inst_due integer;
  v_paid integer;
  v_active_due integer := 0;
  v_max_end date;
  v_max_start date;
begin
  select coalesce(sum(i.amount_due_dh), 0)::integer into v_inst_due
  from public.installments i
  where i.student_id = p_student_id and i.period_month = p_month;

  select coalesce(sum(p.amount_dh), 0)::integer into v_paid
  from public.installments i
  join public.payments p on p.installment_id = i.id and p.voided_at is null
  where i.student_id = p_student_id and i.period_month = p_month;

  -- Inscriptions couvrant le mois ; si plusieurs, on garde la plus longue puis la plus récente.
  select max(coalesce(e.end_month, date '9999-12-01')) into v_max_end
  from public.enrollments e
  where e.student_id = p_student_id
    and e.start_month <= p_month
    and (e.end_month is null or e.end_month >= p_month);

  if v_max_end is not null then
    select max(e.start_month) into v_max_start
    from public.enrollments e
    where e.student_id = p_student_id
      and e.start_month <= p_month
      and (e.end_month is null or e.end_month >= p_month)
      and coalesce(e.end_month, date '9999-12-01') = v_max_end;

    select coalesce(sum(e.monthly_amount_dh), 0)::integer into v_active_due
    from public.enrollments e
    where e.student_id = p_student_id
      and e.start_month <= p_month
      and (e.end_month is null or e.end_month >= p_month)
      and coalesce(e.end_month, date '9999-12-01') = v_max_end
      and e.start_month = v_max_start;
  end if;

  if v_active_due > 0 and v_active_due < v_inst_due then
    v_inst_due := v_active_due;
  end if;

  return query select v_inst_due, v_paid;
end;
$$;

-- 4b) Liste d'appel d'un groupe : élèves actifs + payé (mois) + absent (séance).
-- Accessible au rôle Absences sans lui ouvrir la table students.
create or replace function public.absence_roster(p_group_id uuid, p_date date, p_month date)
returns table (
  student_id uuid,
  first_name text,
  last_name text,
  parent_phone text,
  student_phone text,
  paid boolean,
  absent boolean
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if public.current_app_role()::text not in ('admin', 'secretary', 'absences') then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;

  return query
  select
    s.id,
    s.first_name,
    s.last_name,
    s.parent_phone,
    s.student_phone,
    (mm.due_dh > 0 and mm.paid_dh >= mm.due_dh) as paid,
    exists (
      select 1 from public.absences a
      where a.student_id = s.id and a.group_id = p_group_id and a.session_date = p_date
    ) as absent
  from public.group_members gm
  join public.students s on s.id = gm.student_id
  left join lateral public.student_month_money(s.id, p_month) mm on true
  where gm.group_id = p_group_id
    and gm.left_on is null
    and s.status = 'active'
  order by s.last_name, s.first_name;
end;
$$;

-- 5) Mise à jour du seul numéro (parent ou élève) : le rôle Absences ne peut rien modifier d'autre.
create or replace function public.set_student_phone(p_student_id uuid, p_field text, p_phone text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clean text := regexp_replace(coalesce(p_phone, ''), '\s', '', 'g');
begin
  if public.current_app_role()::text not in ('admin', 'secretary', 'absences') then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  if p_field not in ('parent', 'student') then
    raise exception 'Champ téléphone inconnu';
  end if;
  if v_clean <> '' and v_clean !~ '^(0|\+212)[5-7][0-9]{8}$' then
    raise exception 'Numéro invalide : 10 chiffres commençant par 05, 06 ou 07';
  end if;
  if p_field = 'parent' then
    update public.students set parent_phone = nullif(v_clean, '') where id = p_student_id;
  else
    update public.students set student_phone = nullif(v_clean, '') where id = p_student_id;
  end if;
  if not found then
    raise exception 'Élève introuvable';
  end if;
end;
$$;

grant execute on function public.absence_roster(uuid, date, date) to authenticated;
grant execute on function public.student_month_money(uuid, date) to authenticated;
grant execute on function public.set_student_phone(uuid, text, text) to authenticated;
