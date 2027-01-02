-- ============================================================
-- Partial payments (paid_cents) + split order status flags
-- ============================================================

-- 1. Track partial payments on orders
alter table orders
  add column if not exists paid_cents integer not null default 0
  check (paid_cents >= 0);

-- Backfill any existing fully paid orders
update orders
set paid_cents = subtotal_cents
where payment_status = 'paid'
  and paid_cents = 0;

-- 2. Split order_status_enabled into live_order_status_enabled (ON)
--    and weekly_code_lookup_enabled (OFF by default)
alter table store_settings
  add column if not exists live_order_status_enabled boolean not null default true,
  add column if not exists weekly_code_lookup_enabled boolean not null default false;

alter table store_settings
  drop column if exists order_status_enabled;

update store_settings
set live_order_status_enabled = true,
    weekly_code_lookup_enabled = false
where id = true;
