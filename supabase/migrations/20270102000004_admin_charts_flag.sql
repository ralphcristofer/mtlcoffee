-- ============================================================
-- Add Admin Charts Tab feature flag to store_settings
-- ============================================================

alter table store_settings
  add column if not exists admin_charts_tab_enabled boolean not null default true;

update store_settings
set admin_charts_tab_enabled = true
where id = true;
