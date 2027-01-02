-- ============================================================
-- Milk choices on order_items + Weekly expenses table
-- ============================================================

-- 1. Store selected milk choice per order line item
alter table order_items
  add column if not exists milk_choice text
  check (
    milk_choice is null
    or milk_choice in ('Whole Milk', 'Oat Milk', 'Half n Half')
  );

-- 2. Expenses table tied to sales_weeks
create table if not exists expenses (
  id            uuid primary key default gen_random_uuid(),
  sales_week_id uuid not null references sales_weeks(id) on delete cascade,
  name          text not null check (char_length(trim(name)) > 0 and char_length(name) <= 200),
  price_cents   integer not null check (price_cents >= 0),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index if not exists idx_expenses_sales_week_id on expenses(sales_week_id);
create index if not exists idx_expenses_created_at on expenses(created_at desc);

create trigger expenses_updated_at
  before update on expenses
  for each row execute function update_updated_at();

alter table expenses enable row level security;

create policy "Authenticated can read all expenses"
  on expenses for select
  to authenticated
  using (true);

create policy "Admin or super can insert expenses"
  on expenses for insert
  to authenticated
  with check (
    exists (select 1 from profiles where id = auth.uid() and role in ('admin', 'super'))
  );

create policy "Admin or super can update expenses"
  on expenses for update
  to authenticated
  using (
    exists (select 1 from profiles where id = auth.uid() and role in ('admin', 'super'))
  );

create policy "Admin or super can delete expenses"
  on expenses for delete
  to authenticated
  using (
    exists (select 1 from profiles where id = auth.uid() and role in ('admin', 'super'))
  );
