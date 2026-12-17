-- Espace élèves : l'élève ajoute son numéro et celui d'un parent.
-- Le compte partagé ne voit jamais un numéro en entier (seulement « 06 •• •• •• 78 »),
-- l'admin et le secrétariat voient les numéros complets (fiche, retards, historique).
-- Script idempotent : on peut le relancer sans risque.

-- Numéros masqués pour l'élève choisi (savoir s'ils sont déjà remplis).
create or replace function public.kiosk_student_contact(p_student_id uuid)
returns table (parent_phone_masked text, student_phone_masked text)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if coalesce(public.current_app_role()::text, '') not in ('kiosk', 'admin', 'secretary') then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  return query
  select
    case when s.parent_phone is null then null
         else left(regexp_replace(s.parent_phone, '\D', '', 'g'), 2) || ' •• •• •• ' || right(regexp_replace(s.parent_phone, '\D', '', 'g'), 2) end,
    case when s.student_phone is null then null
         else left(regexp_replace(s.student_phone, '\D', '', 'g'), 2) || ' •• •• •• ' || right(regexp_replace(s.student_phone, '\D', '', 'g'), 2) end
  from public.students s
  where s.id = p_student_id and s.status = 'active';
end;
$$;

-- Enregistrer un numéro depuis l'espace élèves (jamais d'effacement depuis ce compte).
create or replace function public.kiosk_set_student_phone(p_student_id uuid, p_field text, p_phone text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clean text := regexp_replace(coalesce(p_phone, ''), '[\s.-]', '', 'g');
  v_old text;
begin
  if coalesce(public.current_app_role()::text, '') not in ('kiosk', 'admin', 'secretary') then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  if p_field not in ('parent', 'student') then
    raise exception 'Champ téléphone inconnu';
  end if;
  if v_clean ~ '^\+212[5-7][0-9]{8}$' then
    v_clean := '0' || substr(v_clean, 5);
  elsif v_clean ~ '^00212[5-7][0-9]{8}$' then
    v_clean := '0' || substr(v_clean, 6);
  end if;
  if v_clean !~ '^0[5-7][0-9]{8}$' then
    raise exception 'Numéro invalide : 10 chiffres commençant par 05, 06 ou 07.';
  end if;

  select case when p_field = 'parent' then parent_phone else student_phone end into v_old
  from public.students where id = p_student_id and status = 'active'
  for update;
  if not found then
    raise exception 'Élève introuvable';
  end if;
  if v_old is not distinct from v_clean then
    return;
  end if;

  if p_field = 'parent' then
    update public.students set parent_phone = v_clean where id = p_student_id;
  else
    update public.students set student_phone = v_clean where id = p_student_id;
  end if;

  insert into public.audit_log (actor_id, action, entity, entity_id, details)
  values (
    auth.uid(), 'student_self_phone', 'students', p_student_id,
    jsonb_build_object('field', p_field, 'new_phone', v_clean, 'old_phone', v_old, 'via', 'espace_eleves')
  );
end;
$$;

-- L'historique admin inclut aussi les numéros.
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
  where a.action in ('student_self_name', 'student_self_photo', 'student_self_phone')
  order by a.created_at desc
  limit least(greatest(coalesce(p_limit, 100), 1), 500);
end;
$$;

revoke execute on function public.kiosk_student_contact(uuid) from public, anon;
revoke execute on function public.kiosk_set_student_phone(uuid, text, text) from public, anon;
revoke execute on function public.student_self_changes(integer) from public, anon;
grant execute on function public.kiosk_student_contact(uuid) to authenticated, service_role;
grant execute on function public.kiosk_set_student_phone(uuid, text, text) to authenticated, service_role;
grant execute on function public.student_self_changes(integer) to authenticated, service_role;

notify pgrst, 'reload schema';
