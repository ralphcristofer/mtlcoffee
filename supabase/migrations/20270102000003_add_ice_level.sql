-- ============================================================
-- Add ice_level modifier to order_items for iced drinks
-- ============================================================

alter table order_items
  add column if not exists ice_level text
  check (
    ice_level is null
    or ice_level in ('Regular Ice', 'Less Ice')
  );
