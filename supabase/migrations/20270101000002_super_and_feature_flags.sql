-- ============================================================
-- Add 'super' role and single-row store_settings feature flags
-- ============================================================

-- 1. Allow 'super' role in profiles
alter table profiles
  drop constraint if exists profiles_role_check;

alter table profiles
  add constraint profiles_role_check
  check (role in ('admin', 'staff', 'super'));

-- 2. Update RLS policies so 'super' can also manage menu, sales weeks, and orders
drop policy if exists "Admin can insert sales weeks" on sales_weeks;
create policy "Admin or super can insert sales weeks"
  on sales_weeks for insert
  to authenticated
  with check (
    exists (select 1 from profiles where id = auth.uid() and role in ('admin', 'super'))
  );

drop policy if exists "Admin can update sales weeks" on sales_weeks;
create policy "Admin or super can update sales weeks"
  on sales_weeks for update
  to authenticated
  using (
    exists (select 1 from profiles where id = auth.uid() and role in ('admin', 'super'))
  );

drop policy if exists "Admin can update QR targets" on qr_targets;
create policy "Admin or super can update QR targets"
  on qr_targets for update
  to authenticated
  using (
    exists (select 1 from profiles where id = auth.uid() and role in ('admin', 'super'))
  );

drop policy if exists "Admin can insert menu items" on menu_items;
create policy "Admin or super can insert menu items"
  on menu_items for insert
  to authenticated
  with check (
    exists (select 1 from profiles where id = auth.uid() and role in ('admin', 'super'))
  );

drop policy if exists "Admin can update menu items" on menu_items;
create policy "Admin or super can update menu items"
  on menu_items for update
  to authenticated
  using (
    exists (select 1 from profiles where id = auth.uid() and role in ('admin', 'super'))
  );

drop policy if exists "Authenticated can update orders" on orders;
create policy "Authenticated can update orders"
  on orders for update
  to authenticated
  using (
    exists (select 1 from profiles where id = auth.uid() and role in ('admin', 'staff', 'super'))
  );

-- 3. Default category aligned with designer menu
alter table menu_items
  alter column category set default 'COFFEE';

-- 4. Single-row store_settings table for Super feature flags
create table if not exists store_settings (
  id                         boolean primary key default true check (id = true),
  admin_kpi_tab_enabled      boolean not null default true,
  order_status_enabled       boolean not null default true,
  admin_oldest_first_enabled boolean not null default true,
  milk_choices_enabled       boolean not null default true,
  updated_at                 timestamptz not null default now()
);

create trigger store_settings_updated_at
  before update on store_settings
  for each row execute function update_updated_at();

alter table store_settings enable row level security;

create policy "Public can read store settings"
  on store_settings for select
  to anon, authenticated
  using (true);

create policy "Super can update store settings"
  on store_settings for update
  to authenticated
  using (
    exists (select 1 from profiles where id = auth.uid() and role = 'super')
  );

insert into store_settings (id)
values (true)
on conflict (id) do nothing;
