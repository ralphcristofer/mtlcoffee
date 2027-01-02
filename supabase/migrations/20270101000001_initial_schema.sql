-- ============================================================
-- MTL Coffee — Clean Consolidated Initial Schema
-- Tables: profiles, sales_weeks, qr_targets, menu_items,
--         orders, order_items
-- Storage: menu-images
-- RPC: perform_week_rollover
-- ============================================================

create extension if not exists "pgcrypto";

-- ============================================================
-- SHARED TRIGGER FUNCTION
-- ============================================================

create or replace function update_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ============================================================
-- PROFILES (Admin / Staff accounts linked to Supabase Auth)
-- ============================================================

create table profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  email      text not null,
  role       text not null check (role in ('admin', 'staff')),
  created_at timestamptz not null default now()
);

alter table profiles enable row level security;

create policy "Users can read own profile"
  on profiles for select
  to authenticated
  using (auth.uid() = id);

-- ============================================================
-- SALES_WEEKS (Weekly Sunday-Saturday cycle)
-- ============================================================

create table sales_weeks (
  id         uuid primary key default gen_random_uuid(),
  week_label text not null default '',
  start_date date not null,
  end_date   date not null,
  status     text not null default 'open' check (status in ('open', 'closed')),
  created_at timestamptz not null default now(),
  closed_at  timestamptz,

  constraint sales_weeks_dates_valid check (end_date > start_date)
);

create unique index sales_weeks_one_open on sales_weeks(status) where (status = 'open');
create index idx_sales_weeks_status on sales_weeks(status);

create or replace function generate_week_label()
returns trigger
language plpgsql
as $$
begin
  new.week_label := trim(to_char(new.start_date, 'Mon')) || ' ' ||
                    ltrim(to_char(new.start_date, 'DD'), '0') || ' - ' ||
                    trim(to_char(new.end_date, 'Mon')) || ' ' ||
                    ltrim(to_char(new.end_date, 'DD'), '0');
  return new;
end;
$$;

create trigger sales_weeks_auto_label
  before insert or update of start_date, end_date on sales_weeks
  for each row execute function generate_week_label();

alter table sales_weeks enable row level security;

create policy "Public can read open sales week"
  on sales_weeks for select
  to anon
  using (status = 'open');

create policy "Authenticated can read all sales weeks"
  on sales_weeks for select
  to authenticated
  using (true);

create policy "Admin can insert sales weeks"
  on sales_weeks for insert
  to authenticated
  with check (
    exists (select 1 from profiles where id = auth.uid() and role = 'admin')
  );

create policy "Admin can update sales weeks"
  on sales_weeks for update
  to authenticated
  using (
    exists (select 1 from profiles where id = auth.uid() and role = 'admin')
  );

-- ============================================================
-- QR_TARGETS
-- ============================================================

create table qr_targets (
  id         uuid primary key default gen_random_uuid(),
  code       text not null unique,
  label      text not null,
  is_active  boolean not null default true,
  created_at timestamptz not null default now()
);

alter table qr_targets enable row level security;

create policy "Public can read active QR targets"
  on qr_targets for select
  to anon
  using (is_active = true);

create policy "Authenticated can read all QR targets"
  on qr_targets for select
  to authenticated
  using (true);

create policy "Admin can update QR targets"
  on qr_targets for update
  to authenticated
  using (
    exists (select 1 from profiles where id = auth.uid() and role = 'admin')
  );

-- ============================================================
-- MENU_ITEMS (Soft-deactivate via is_active; never hard-deleted)
-- ============================================================

create table menu_items (
  id            uuid primary key default gen_random_uuid(),
  category      text not null default 'Hot Coffee',
  name          text not null check (char_length(trim(name)) > 0),
  description   text,
  price_cents   integer not null check (price_cents >= 0),
  is_active     boolean not null default true,
  display_order integer not null default 0,
  image_url     text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index idx_menu_items_active on menu_items(is_active, display_order) where (is_active = true);

create trigger menu_items_updated_at
  before update on menu_items
  for each row execute function update_updated_at();

alter table menu_items enable row level security;

create policy "Public can read active menu items"
  on menu_items for select
  to anon
  using (is_active = true);

create policy "Authenticated can read all menu items"
  on menu_items for select
  to authenticated
  using (true);

create policy "Admin can insert menu items"
  on menu_items for insert
  to authenticated
  with check (
    exists (select 1 from profiles where id = auth.uid() and role = 'admin')
  );

create policy "Admin can update menu items"
  on menu_items for update
  to authenticated
  using (
    exists (select 1 from profiles where id = auth.uid() and role = 'admin')
  );

-- ============================================================
-- ORDERS
-- ============================================================

create table orders (
  id                  uuid primary key default gen_random_uuid(),
  order_number        text not null unique,
  lookup_code         text not null check (char_length(lookup_code) = 4),
  customer_name       text not null check (char_length(trim(customer_name)) > 0),
  customer_note       text check (customer_note is null or char_length(customer_note) <= 500),
  internal_note       text check (internal_note is null or char_length(internal_note) <= 1000),
  qr_target_id        uuid not null references qr_targets(id),
  sales_week_id       uuid not null references sales_weeks(id),
  status              text not null default 'new'
                        check (status in ('new', 'ready', 'complete', 'cancelled')),
  payment_status      text not null default 'unpaid'
                        check (payment_status in ('unpaid', 'paid', 'refunded')),
  subtotal_cents      integer not null default 0 check (subtotal_cents >= 0),
  idempotency_key     text,
  request_fingerprint text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create index idx_orders_sales_week on orders(sales_week_id, created_at desc);
create index idx_orders_status on orders(status);
create index idx_orders_order_number on orders(order_number);
create unique index idx_orders_week_lookup_code on orders(sales_week_id, lookup_code);
create unique index idx_orders_idempotency_key on orders(idempotency_key) where (idempotency_key is not null);

create trigger orders_updated_at
  before update on orders
  for each row execute function update_updated_at();

alter table orders enable row level security;

create policy "Public can read orders for tracking"
  on orders for select
  to anon
  using (true);

create policy "Authenticated can read all orders"
  on orders for select
  to authenticated
  using (true);

create policy "Authenticated can update orders"
  on orders for update
  to authenticated
  using (
    exists (select 1 from profiles where id = auth.uid() and role in ('admin', 'staff'))
  );

-- ============================================================
-- ORDER_ITEMS (Frozen historical snapshots)
-- ============================================================

create table order_items (
  id                 uuid primary key default gen_random_uuid(),
  order_id           uuid not null references orders(id) on delete cascade,
  menu_item_id       uuid not null references menu_items(id),
  item_name_snapshot text not null,
  unit_price_cents   integer not null check (unit_price_cents >= 0),
  quantity           integer not null check (quantity >= 1 and quantity <= 99),
  line_total_cents   integer not null check (line_total_cents >= 0)
);

create index idx_order_items_order on order_items(order_id);

alter table order_items enable row level security;

create policy "Public can read order items"
  on order_items for select
  to anon
  using (true);

create policy "Authenticated can read all order items"
  on order_items for select
  to authenticated
  using (true);

-- ============================================================
-- REALTIME
-- ============================================================

alter publication supabase_realtime add table orders;

-- ============================================================
-- STORAGE BUCKET (menu-images)
-- ============================================================

insert into storage.buckets (id, name, public)
values ('menu-images', 'menu-images', true)
on conflict (id) do nothing;

create policy "Public can view menu images"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'menu-images');

create policy "Authenticated can upload menu images"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'menu-images');

create policy "Authenticated can update menu images"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'menu-images');

create policy "Authenticated can delete menu images"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'menu-images');

-- ============================================================
-- WEEKLY SALES WEEK ROLLOVER RPC
-- Closes stale open week, deactivates menu items, opens next
-- Sunday-Saturday week (America/Montreal timezone).
-- ============================================================

create or replace function perform_week_rollover(skip_menu_deactivation boolean default false)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_local_now timestamp without time zone := timezone('America/Montreal', now());
  v_local_date date := v_local_now::date;
  v_current_week_start date := v_local_date - extract(dow from v_local_date)::int;
  v_open_week sales_weeks%rowtype;
  v_existing_open_week sales_weeks%rowtype;
  v_existing_target_week sales_weeks%rowtype;
  v_inserted_week sales_weeks%rowtype;
  v_latest_end_date date;
  v_target_start_date date;
  v_target_end_date date;
  v_closed_count integer := 0;
  v_menu_items_deactivated_count integer := 0;
begin
  select *
  into v_open_week
  from sales_weeks
  where status = 'open'
  order by start_date desc, created_at desc
  for update skip locked
  limit 1;

  if found then
    if v_open_week.end_date >= v_local_date then
      return jsonb_build_object(
        'success', true,
        'action', 'noop',
        'message', 'Open sales week already covers the current Montreal date.',
        'sales_week', to_jsonb(v_open_week),
        'new_open_week_id', v_open_week.id
      );
    end if;

    v_target_start_date := v_open_week.end_date + 1;
  else
    select *
    into v_existing_open_week
    from sales_weeks
    where status = 'open'
    order by start_date desc, created_at desc
    limit 1;

    if found then
      return jsonb_build_object(
        'success', true,
        'action', 'noop',
        'message', 'An open sales week already exists.',
        'sales_week', to_jsonb(v_existing_open_week),
        'new_open_week_id', v_existing_open_week.id
      );
    end if;

    select max(end_date) into v_latest_end_date from sales_weeks;
    v_target_start_date := greatest(
      v_current_week_start,
      coalesce(v_latest_end_date + 1, v_current_week_start)
    );
  end if;

  if extract(dow from v_target_start_date)::int <> 0 then
    v_target_start_date := v_target_start_date + ((7 - extract(dow from v_target_start_date)::int) % 7);
  end if;

  v_target_end_date := v_target_start_date + 6;

  select *
  into v_existing_target_week
  from sales_weeks
  where start_date = v_target_start_date
    and end_date = v_target_end_date
  order by created_at desc
  limit 1;

  if found then
    if v_existing_target_week.status = 'open' then
      return jsonb_build_object(
        'success', true,
        'action', 'noop',
        'message', 'Target sales week already exists and is open.',
        'sales_week', to_jsonb(v_existing_target_week),
        'new_open_week_id', v_existing_target_week.id
      );
    end if;

    return jsonb_build_object(
      'success', false,
      'action', 'conflict',
      'message', 'Target sales week already exists as closed.'
    );
  end if;

  if v_open_week.id is not null then
    update sales_weeks
    set status = 'closed',
        closed_at = coalesce(closed_at, now())
    where id = v_open_week.id
      and status = 'open';
    get diagnostics v_closed_count = row_count;
  end if;

  if not skip_menu_deactivation then
    update menu_items
    set is_active = false
    where is_active = true;
    get diagnostics v_menu_items_deactivated_count = row_count;
  end if;

  insert into sales_weeks (start_date, end_date, status)
  values (v_target_start_date, v_target_end_date, 'open')
  on conflict (status) where (status = 'open') do nothing
  returning *
  into v_inserted_week;

  if v_inserted_week.id is null then
    select *
    into v_existing_open_week
    from sales_weeks
    where status = 'open'
    order by start_date desc, created_at desc
    limit 1;

    return jsonb_build_object(
      'success', true,
      'action', 'noop',
      'message', 'Another process opened the next sales week first.',
      'sales_week', to_jsonb(v_existing_open_week),
      'new_open_week_id', v_existing_open_week.id
    );
  end if;

  return jsonb_build_object(
    'success', true,
    'action', case when v_open_week.id is null then 'opened' else 'rolled_over' end,
    'message', 'Weekly sales rollover completed.',
    'sales_week', to_jsonb(v_inserted_week),
    'new_open_week_id', v_inserted_week.id,
    'sales_weeks_closed_count', v_closed_count,
    'menu_items_deactivated_count', v_menu_items_deactivated_count
  );
end;
$$;

revoke all on function perform_week_rollover(boolean) from public, anon, authenticated;
grant execute on function perform_week_rollover(boolean) to service_role;
