-- Catégorie de charge « Salaires profs » : la page Caisse compte ces charges comme des salaires,
-- jamais comme des sorties ordinaires.
insert into public.expense_categories (id, code, name, sort_order)
values ('70000000-0000-4000-8000-000000000009', 'salaries', 'Salaires profs', 15)
on conflict (code) do nothing;
