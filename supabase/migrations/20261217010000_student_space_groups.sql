-- Espace élèves : choisir son groupe (niveau), puis son nom dans la liste.
-- Seulement les noms et l'identifiant : ni téléphones, ni paiements.
-- Script idempotent : on peut le relancer sans risque.

create or replace function public.kiosk_levels()
returns table (id uuid, code text, name text, color text, students integer)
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
  select l.id, l.code, l.name, l.color,
         (select count(*)::int from public.students s where s.level_id = l.id and s.status = 'active')
  from public.levels l
  order by l.sort_order;
end;
$$;

create or replace function public.kiosk_level_students(p_level_id uuid)
returns table (
  id uuid, first_name text, last_name text, level_code text, level_name text, has_photo boolean
)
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
  select s.id, s.first_name, s.last_name, l.code, l.name, (s.photo_path is not null)
  from public.students s
  join public.levels l on l.id = s.level_id
  where s.level_id = p_level_id and s.status = 'active'
  order by s.last_name, s.first_name
  limit 500;
end;
$$;

revoke execute on function public.kiosk_levels() from public, anon;
revoke execute on function public.kiosk_level_students(uuid) from public, anon;
grant execute on function public.kiosk_levels() to authenticated, service_role;
grant execute on function public.kiosk_level_students(uuid) to authenticated, service_role;

notify pgrst, 'reload schema';
