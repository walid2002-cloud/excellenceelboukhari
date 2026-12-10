-- Charges du centre : catégories, charges, règlements, justificatifs, historique.
-- Préserve toutes les données existantes.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.expense_categories (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  sort_order integer not null default 100,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint expense_categories_name_not_blank check (char_length(btrim(name)) > 0)
);

create table public.center_expenses (
  id uuid primary key default gen_random_uuid(),
  label text not null,
  category_id uuid not null references public.expense_categories (id),
  amount_due_dh integer not null check (amount_due_dh > 0),
  period_month date not null,
  due_date date not null,
  notes text,
  attachment_path text,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  voided_at timestamptz,
  void_reason text,
  voided_by uuid references public.profiles (id),
  constraint center_expenses_label_not_blank check (char_length(btrim(label)) > 0),
  constraint center_expenses_month check (period_month = date_trunc('month', period_month)::date)
);

create table public.expense_payments (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null references public.center_expenses (id),
  amount_dh integer not null check (amount_dh > 0),
  paid_on date not null default current_date,
  method public.payment_method not null default 'cash',
  notes text,
  recorded_by uuid references public.profiles (id),
  idempotency_key uuid not null unique,
  voided_at timestamptz,
  void_reason text,
  voided_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);

create index center_expenses_period_idx on public.center_expenses (period_month);
create index center_expenses_category_idx on public.center_expenses (category_id);
create index expense_payments_expense_idx on public.expense_payments (expense_id) where voided_at is null;
create index expense_payments_paid_on_idx on public.expense_payments (paid_on desc);

insert into public.expense_categories (id, code, name, sort_order) values
  ('70000000-0000-4000-8000-000000000001', 'rent', 'Loyer', 10),
  ('70000000-0000-4000-8000-000000000002', 'utilities', 'Eau et électricité', 20),
  ('70000000-0000-4000-8000-000000000003', 'internet', 'Internet', 30),
  ('70000000-0000-4000-8000-000000000004', 'supplies', 'Fournitures', 40),
  ('70000000-0000-4000-8000-000000000005', 'cleaning', 'Ménage', 50),
  ('70000000-0000-4000-8000-000000000006', 'ads', 'Publicité', 60),
  ('70000000-0000-4000-8000-000000000007', 'maintenance', 'Maintenance', 70),
  ('70000000-0000-4000-8000-000000000008', 'other', 'Autres', 80);

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create or replace function public.touch_center_expense()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger center_expenses_touch
before update on public.center_expenses
for each row execute function public.touch_center_expense();

create or replace function public.lock_expense_payment_row()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'UPDATE'
     and old.voided_at is null
     and new.voided_at is not null
     and current_setting('app.allow_void', true) = 'on' then
    return new;
  end if;
  if tg_op = 'UPDATE' and (
    old.amount_dh is distinct from new.amount_dh
    or old.paid_on is distinct from new.paid_on
    or old.method is distinct from new.method
    or old.expense_id is distinct from new.expense_id
    or old.idempotency_key is distinct from new.idempotency_key
  ) then
    raise exception 'Les règlements de charges sont immuables';
  end if;
  if tg_op = 'DELETE' then
    raise exception 'Les règlements de charges ne peuvent pas être supprimés';
  end if;
  return new;
end;
$$;

create trigger expense_payments_immutable
before update or delete on public.expense_payments
for each row execute function public.lock_expense_payment_row();

-- ---------------------------------------------------------------------------
-- RPCs admin
-- ---------------------------------------------------------------------------

create or replace function public.create_expense_category(
  p_code text,
  p_name text,
  p_sort_order integer default 100
) returns public.expense_categories
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.expense_categories;
begin
  if public.current_app_role() is distinct from 'admin' then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  insert into public.expense_categories (code, name, sort_order)
  values (lower(btrim(p_code)), btrim(p_name), coalesce(p_sort_order, 100))
  returning * into v_row;
  insert into public.audit_log (actor_id, action, entity, entity_id, details)
  values (auth.uid(), 'expense_category_created', 'expense_categories', v_row.id,
    jsonb_build_object('code', v_row.code, 'name', v_row.name));
  return v_row;
end;
$$;

create or replace function public.create_center_expense(
  p_label text,
  p_category_id uuid,
  p_amount_due integer,
  p_period_month date,
  p_due_date date,
  p_notes text default null,
  p_attachment_path text default null
) returns public.center_expenses
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.center_expenses;
  v_month date;
begin
  if public.current_app_role() is distinct from 'admin' then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  if p_amount_due is null or p_amount_due <= 0 then
    raise exception 'Le montant dû doit être supérieur à zéro';
  end if;
  if not exists (select 1 from public.expense_categories where id = p_category_id and active) then
    raise exception 'Catégorie introuvable';
  end if;
  v_month := date_trunc('month', p_period_month)::date;
  insert into public.center_expenses (
    label, category_id, amount_due_dh, period_month, due_date, notes, attachment_path, created_by
  ) values (
    btrim(p_label),
    p_category_id,
    p_amount_due,
    v_month,
    coalesce(p_due_date, v_month + 4),
    nullif(btrim(coalesce(p_notes, '')), ''),
    nullif(btrim(coalesce(p_attachment_path, '')), ''),
    auth.uid()
  ) returning * into v_row;
  insert into public.audit_log (actor_id, action, entity, entity_id, details)
  values (
    auth.uid(),
    'expense_created',
    'center_expenses',
    v_row.id,
    jsonb_build_object(
      'label', v_row.label,
      'amount_due_dh', v_row.amount_due_dh,
      'period_month', v_row.period_month,
      'category_id', v_row.category_id
    )
  );
  return v_row;
end;
$$;

create or replace function public.update_center_expense(
  p_id uuid,
  p_label text,
  p_category_id uuid,
  p_amount_due integer,
  p_period_month date,
  p_due_date date,
  p_notes text default null
) returns public.center_expenses
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.center_expenses;
  v_paid integer;
  v_month date;
begin
  if public.current_app_role() is distinct from 'admin' then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  select * into v_row from public.center_expenses where id = p_id and voided_at is null;
  if not found then
    raise exception 'Charge introuvable';
  end if;
  if p_amount_due is null or p_amount_due <= 0 then
    raise exception 'Le montant dû doit être supérieur à zéro';
  end if;
  select coalesce(sum(amount_dh), 0) into v_paid
  from public.expense_payments
  where expense_id = p_id and voided_at is null;
  if p_amount_due < v_paid then
    raise exception 'Le montant dû ne peut pas être inférieur aux règlements déjà saisis (%)', v_paid;
  end if;
  if not exists (select 1 from public.expense_categories where id = p_category_id and active) then
    raise exception 'Catégorie introuvable';
  end if;
  v_month := date_trunc('month', p_period_month)::date;
  update public.center_expenses
  set
    label = btrim(p_label),
    category_id = p_category_id,
    amount_due_dh = p_amount_due,
    period_month = v_month,
    due_date = p_due_date,
    notes = nullif(btrim(coalesce(p_notes, '')), '')
  where id = p_id
  returning * into v_row;
  insert into public.audit_log (actor_id, action, entity, entity_id, details)
  values (
    auth.uid(),
    'expense_updated',
    'center_expenses',
    v_row.id,
    jsonb_build_object('label', v_row.label, 'amount_due_dh', v_row.amount_due_dh, 'period_month', v_row.period_month)
  );
  return v_row;
end;
$$;

create or replace function public.void_center_expense(p_id uuid, p_reason text)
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
    raise exception 'Indiquez le motif de l''annulation';
  end if;
  if exists (
    select 1 from public.expense_payments
    where expense_id = p_id and voided_at is null
  ) then
    raise exception 'Annulez d''abord les règlements de cette charge';
  end if;
  update public.center_expenses
  set voided_at = now(), void_reason = btrim(p_reason), voided_by = auth.uid()
  where id = p_id and voided_at is null;
  if not found then
    raise exception 'Charge introuvable ou déjà annulée';
  end if;
  insert into public.audit_log (actor_id, action, entity, entity_id, details)
  values (auth.uid(), 'expense_voided', 'center_expenses', p_id, jsonb_build_object('reason', btrim(p_reason)));
end;
$$;

create or replace function public.set_expense_attachment(p_id uuid, p_path text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old text;
begin
  if public.current_app_role() is distinct from 'admin' then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  select attachment_path into v_old from public.center_expenses where id = p_id and voided_at is null;
  if not found then
    raise exception 'Charge introuvable';
  end if;
  if p_path is null or btrim(p_path) = '' then
    raise exception 'Chemin de justificatif manquant';
  end if;
  if split_part(p_path, '/', 1) is distinct from p_id::text then
    raise exception 'Chemin de justificatif invalide';
  end if;
  update public.center_expenses set attachment_path = p_path where id = p_id;
  insert into public.audit_log (actor_id, action, entity, entity_id, details)
  values (auth.uid(), 'expense_attachment_set', 'center_expenses', p_id, jsonb_build_object('path', p_path, 'previous', v_old));
end;
$$;

create or replace function public.record_expense_payment(
  p_expense_id uuid,
  p_amount integer,
  p_paid_on date,
  p_method public.payment_method,
  p_notes text,
  p_idempotency_key uuid
) returns public.expense_payments
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing public.expense_payments;
  v_expense public.center_expenses;
  v_paid integer;
  v_row public.expense_payments;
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

  select * into v_existing from public.expense_payments where idempotency_key = p_idempotency_key;
  if found then
    return v_existing;
  end if;

  select * into v_expense from public.center_expenses where id = p_expense_id and voided_at is null;
  if not found then
    raise exception 'Charge introuvable';
  end if;

  select coalesce(sum(amount_dh), 0) into v_paid
  from public.expense_payments
  where expense_id = p_expense_id and voided_at is null;

  if v_paid + p_amount > v_expense.amount_due_dh then
    raise exception 'Le règlement dépasse le reste à payer (%)', v_expense.amount_due_dh - v_paid;
  end if;

  insert into public.expense_payments (
    expense_id, amount_dh, paid_on, method, notes, recorded_by, idempotency_key
  ) values (
    p_expense_id,
    p_amount,
    coalesce(p_paid_on, current_date),
    coalesce(p_method, 'cash'),
    nullif(btrim(coalesce(p_notes, '')), ''),
    auth.uid(),
    p_idempotency_key
  ) returning * into v_row;

  insert into public.audit_log (actor_id, action, entity, entity_id, details)
  values (
    auth.uid(),
    'expense_payment_recorded',
    'expense_payments',
    v_row.id,
    jsonb_build_object(
      'expense_id', p_expense_id,
      'amount_dh', p_amount,
      'paid_on', coalesce(p_paid_on, current_date)
    )
  );
  return v_row;
exception
  when unique_violation then
    select * into v_existing from public.expense_payments where idempotency_key = p_idempotency_key;
    if found then return v_existing; end if;
    raise;
end;
$$;

create or replace function public.void_expense_payment(p_payment_id uuid, p_reason text)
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
  update public.expense_payments
  set voided_at = now(), void_reason = btrim(p_reason), voided_by = auth.uid()
  where id = p_payment_id and voided_at is null;
  if not found then
    raise exception 'Règlement introuvable ou déjà annulé';
  end if;
  insert into public.audit_log (actor_id, action, entity, entity_id, details)
  values (
    auth.uid(),
    'expense_payment_voided',
    'expense_payments',
    p_payment_id,
    jsonb_build_object('reason', btrim(p_reason))
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table public.expense_categories enable row level security;
alter table public.center_expenses enable row level security;
alter table public.expense_payments enable row level security;

create policy expense_categories_read on public.expense_categories
  for select to authenticated
  using (public.current_app_role() in ('admin', 'associate'));

create policy center_expenses_read on public.center_expenses
  for select to authenticated
  using (public.current_app_role() in ('admin', 'associate'));

create policy expense_payments_read on public.expense_payments
  for select to authenticated
  using (public.current_app_role() in ('admin', 'associate'));

-- ---------------------------------------------------------------------------
-- Storage justificatifs (privé)
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'expense-receipts',
  'expense-receipts',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
on conflict (id) do nothing;

create policy expense_receipts_read on storage.objects
  for select to authenticated
  using (
    bucket_id = 'expense-receipts'
    and public.current_app_role() in ('admin', 'associate')
  );

create policy expense_receipts_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'expense-receipts'
    and public.current_app_role() = 'admin'
  );

create policy expense_receipts_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'expense-receipts'
    and public.current_app_role() = 'admin'
  );

create policy expense_receipts_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'expense-receipts'
    and public.current_app_role() = 'admin'
  );
