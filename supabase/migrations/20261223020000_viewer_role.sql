-- Nouveau rôle « viewer » : une seule page en darija, lecture seule.
-- La page reçoit ses totaux du serveur ; ce compte ne lit et ne modifie aucune table directement.
-- Script idempotent : on peut le relancer sans risque.

alter type public.app_role add value if not exists 'viewer';

-- Les règles « tout compte connecté peut lire » excluent « viewer » en plus de « kiosk ».
do $$
declare
  r record;
begin
  for r in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and cmd = 'SELECT'
      and qual ilike '%current_app_role() is not null%'
  loop
    execute format(
      'alter policy %I on %I.%I using (public.current_app_role() is not null and public.current_app_role()::text not in (%L, %L))',
      r.policyname, r.schemaname, r.tablename, 'kiosk', 'viewer'
    );
  end loop;
end;
$$;
