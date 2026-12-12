-- Corrige l'erreur « duplicate key value violates unique constraint payments_receipt_number_key »
-- à l'encaissement : le compteur des reçus était en retard sur des reçus REC-AAAA-NNNNN déjà
-- présents (insérés à la main ou par un script), donc chaque nouveau numéro existait déjà.

-- 1. Remet le compteur de chaque année au plus grand numéro déjà utilisé.
insert into public.receipt_counters as c (year, last_value)
select
  substring(receipt_number from '^REC-(\d{4})-\d+$')::int as year,
  max(substring(receipt_number from '^REC-\d{4}-(\d+)$')::int) as last_value
from public.payments
where receipt_number ~ '^REC-\d{4}-\d+$'
group by 1
on conflict (year) do update
  set last_value = greatest(c.last_value, excluded.last_value);

-- 2. Le générateur saute désormais tout numéro déjà pris, pour que ça ne se reproduise pas.
create or replace function public.next_receipt_number(p_year integer)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v integer;
  v_number text;
begin
  loop
    insert into public.receipt_counters as c (year, last_value)
    values (p_year, 1)
    on conflict (year) do update
      set last_value = c.last_value + 1
    returning last_value into v;
    v_number := 'REC-' || p_year::text || '-' || lpad(v::text, 5, '0');
    exit when not exists (select 1 from public.payments where receipt_number = v_number);
  end loop;
  return v_number;
end;
$$;
