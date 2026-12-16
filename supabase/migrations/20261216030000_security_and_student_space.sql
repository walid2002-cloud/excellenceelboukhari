-- Sécurité + espace élèves (compte partagé).
-- 1) Correction de 3 fonctions qui ne bloquaient pas un visiteur non connecté.
-- 2) Plus aucune fonction de la base n'est appelable sans être connecté.
-- 3) Nouveau rôle « kiosk » (Espace élèves) : il peut seulement chercher un élève,
--    corriger son nom et enregistrer sa photo. Rien d'autre (ni paiements, ni téléphones).
-- Script idempotent : on peut le relancer sans risque.

alter type public.app_role add value if not exists 'kiosk';

-- ---------------------------------------------------------------------------
-- 1) Contrôles de rôle corrigés (un rôle vide passait le test « not in »)
-- ---------------------------------------------------------------------------
create or replace function public.absence_roster(p_group_id uuid, p_date date, p_month date)
returns table (
  student_id uuid, first_name text, last_name text, parent_phone text,
  student_phone text, paid boolean, absent boolean
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if coalesce(public.current_app_role()::text, '') not in ('admin', 'secretary', 'absences') then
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

create or replace function public.set_student_phone(p_student_id uuid, p_field text, p_phone text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clean text := regexp_replace(coalesce(p_phone, ''), '\s', '', 'g');
begin
  if coalesce(public.current_app_role()::text, '') not in ('admin', 'secretary', 'absences') then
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

-- ---------------------------------------------------------------------------
-- 2) Aucune fonction appelable sans connexion.
--    On retire le droit à « public » et « anon » ; les comptes connectés gardent
--    exactement les mêmes droits qu'avant.
-- ---------------------------------------------------------------------------
do $$
declare
  r record;
  v_auth boolean;
begin
  for r in
    select p.oid, p.oid::regprocedure as sig
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prokind = 'f'
      and has_function_privilege('anon', p.oid, 'execute')
  loop
    v_auth := has_function_privilege('authenticated', r.oid, 'execute');
    execute format('revoke execute on function %s from public, anon', r.sig);
    if v_auth then
      execute format('grant execute on function %s to authenticated', r.sig);
    end if;
    execute format('grant execute on function %s to service_role', r.sig);
  end loop;
end;
$$;

-- Fonction interne (appelée seulement par absence_roster) : jamais en direct.
revoke execute on function public.student_month_money(uuid, date) from public, anon, authenticated;

-- Les prochaines fonctions ne seront plus ouvertes aux visiteurs par défaut.
do $$
begin
  execute 'alter default privileges in schema public revoke execute on functions from public';
  execute 'alter default privileges in schema public revoke execute on functions from anon';
exception when others then
  null;
end;
$$;

-- Les règles « tout compte connecté peut lire » excluent désormais le compte Espace élèves
-- (il ne doit voir ni paiements, ni échéances, ni inscriptions, ni groupes, ni profs).
do $$
declare
  r record;
begin
  for r in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and cmd = 'SELECT'
      and replace(qual, ' ', '') in ('(current_app_role()ISNOTNULL)', 'current_app_role()ISNOTNULL')
  loop
    execute format(
      'alter policy %I on %I.%I using (public.current_app_role() is not null and public.current_app_role()::text <> %L)',
      r.policyname, r.schemaname, r.tablename, 'kiosk'
    );
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3) Espace élèves (compte partagé « kiosk »)
-- ---------------------------------------------------------------------------
create or replace function public.kiosk_search_students(p_query text)
returns table (
  id uuid, first_name text, last_name text, level_code text, level_name text, has_photo boolean
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_q text := btrim(coalesce(p_query, ''));
  v_code text;
begin
  if coalesce(public.current_app_role()::text, '') not in ('kiosk', 'admin', 'secretary') then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  if char_length(v_q) < 2 or char_length(v_q) > 60 then
    return;
  end if;
  -- Identifiant affiché (ex. 1BAC-0014, C-0004) : 4 derniers caractères de l'identifiant interne.
  if v_q ~ '[0-9]' then
    v_code := upper(right(regexp_replace(v_q, '^.*[-[:space:]]', ''), 4));
  end if;

  return query
  select s.id, s.first_name, s.last_name, l.code, l.name, (s.photo_path is not null)
  from public.students s
  join public.levels l on l.id = s.level_id
  where s.status = 'active'
    and (
      (v_code is not null and char_length(v_code) = 4
        and upper(right(replace(s.id::text, '-', ''), 4)) = v_code)
      or (s.first_name || ' ' || s.last_name) ilike '%' || v_q || '%'
      or (s.last_name || ' ' || s.first_name) ilike '%' || v_q || '%'
    )
  order by s.last_name, s.first_name
  limit 15;
end;
$$;

create or replace function public.kiosk_update_student_name(
  p_student_id uuid, p_first_name text, p_last_name text
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_first text := regexp_replace(btrim(coalesce(p_first_name, '')), '\s+', ' ', 'g');
  v_last text := regexp_replace(btrim(coalesce(p_last_name, '')), '\s+', ' ', 'g');
  v_old record;
begin
  if coalesce(public.current_app_role()::text, '') not in ('kiosk', 'admin', 'secretary') then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  if char_length(v_first) < 2 or char_length(v_first) > 50
     or char_length(v_last) < 2 or char_length(v_last) > 50 then
    raise exception 'Le prénom et le nom doivent contenir entre 2 et 50 caractères.';
  end if;
  if v_first !~ '^[[:alpha:][:space:]''’.-]+$' or v_last !~ '^[[:alpha:][:space:]''’.-]+$' then
    raise exception 'Le nom ne peut contenir que des lettres, des espaces, des tirets ou des apostrophes.';
  end if;

  select first_name, last_name into v_old
  from public.students where id = p_student_id and status = 'active'
  for update;
  if not found then
    raise exception 'Élève introuvable';
  end if;
  if v_old.first_name = v_first and v_old.last_name = v_last then
    return;
  end if;

  update public.students set first_name = v_first, last_name = v_last where id = p_student_id;

  insert into public.audit_log (actor_id, action, entity, entity_id, details)
  values (
    auth.uid(), 'student_self_name', 'students', p_student_id,
    jsonb_build_object(
      'old_first_name', v_old.first_name, 'old_last_name', v_old.last_name,
      'new_first_name', v_first, 'new_last_name', v_last,
      'via', 'espace_eleves'
    )
  );
end;
$$;

create or replace function public.kiosk_set_student_photo(p_student_id uuid, p_path text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old text;
begin
  if coalesce(public.current_app_role()::text, '') not in ('kiosk', 'admin', 'secretary') then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  if p_path is null or p_path !~ ('^' || p_student_id::text || '/[0-9a-f-]{36}\.(jpg|png|webp)$') then
    raise exception 'Photo invalide';
  end if;

  select photo_path into v_old
  from public.students where id = p_student_id and status = 'active'
  for update;
  if not found then
    raise exception 'Élève introuvable';
  end if;

  update public.students set photo_path = p_path where id = p_student_id;

  insert into public.audit_log (actor_id, action, entity, entity_id, details)
  values (
    auth.uid(), 'student_self_photo', 'students', p_student_id,
    jsonb_build_object('old_path', v_old, 'new_path', p_path, 'via', 'espace_eleves')
  );
end;
$$;

-- Liste des changements faits depuis l'espace élèves (lecture admin / secrétariat).
create or replace function public.student_self_changes(p_limit integer default 100)
returns table (
  id uuid, created_at timestamptz, action text, student_id uuid,
  first_name text, last_name text, details jsonb
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if coalesce(public.current_app_role()::text, '') not in ('admin', 'secretary') then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  return query
  select a.id, a.created_at, a.action, a.entity_id, s.first_name, s.last_name, a.details
  from public.audit_log a
  left join public.students s on s.id = a.entity_id
  where a.action in ('student_self_name', 'student_self_photo')
  order by a.created_at desc
  limit least(greatest(coalesce(p_limit, 100), 1), 500);
end;
$$;

revoke execute on function public.kiosk_search_students(text) from public, anon;
revoke execute on function public.kiosk_update_student_name(uuid, text, text) from public, anon;
revoke execute on function public.kiosk_set_student_photo(uuid, text) from public, anon;
revoke execute on function public.student_self_changes(integer) from public, anon;
grant execute on function public.kiosk_search_students(text) to authenticated, service_role;
grant execute on function public.kiosk_update_student_name(uuid, text, text) to authenticated, service_role;
grant execute on function public.kiosk_set_student_photo(uuid, text) to authenticated, service_role;
grant execute on function public.student_self_changes(integer) to authenticated, service_role;

notify pgrst, 'reload schema';
