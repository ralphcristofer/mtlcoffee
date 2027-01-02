import { createClient } from '@supabase/supabase-js'
import { ensureCurrentSalesWeek } from '../../../_lib/currentSalesWeek.ts'

interface Env {
  SUPABASE_URL: string
  SUPABASE_SERVICE_ROLE_KEY: string
}

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const { orderNumber } = context.params as { orderNumber: string }
  const normalized = orderNumber.trim()
  const upperCode = normalized.toUpperCase()

  const supabase = createClient(
    context.env.SUPABASE_URL,
    context.env.SUPABASE_SERVICE_ROLE_KEY
  )

  const { data: settings } = await supabase
    .from('store_settings')
    .select('live_order_status_enabled, weekly_code_lookup_enabled')
    .eq('id', true)
    .maybeSingle()

  const weeklyCodeEnabled = settings?.weekly_code_lookup_enabled === true
  const liveStatusEnabled = settings?.live_order_status_enabled !== false

  const isFourCharCode = /^[A-Z0-9]{4}$/.test(upperCode)
  if (isFourCharCode && !weeklyCodeEnabled) {
    return Response.json(
      { error: 'Weekly 4-character code lookup is currently disabled' },
      { status: 403 }
    )
  }

  let { data: order, error: orderError } = await supabase
    .from('orders')
    .select('id, order_number, lookup_code, customer_name, customer_note, status, payment_status, subtotal_cents, created_at')
    .eq('order_number', normalized)
    .maybeSingle()

  if (!order && isFourCharCode) {
    const { salesWeek } = await ensureCurrentSalesWeek(supabase)
    if (salesWeek) {
      const lookupResult = await supabase
        .from('orders')
        .select('id, order_number, lookup_code, customer_name, customer_note, status, payment_status, subtotal_cents, created_at')
        .eq('sales_week_id', salesWeek.id)
        .eq('lookup_code', upperCode)
        .maybeSingle()

      order = lookupResult.data
      orderError = lookupResult.error
    }
  }

  if (orderError || !order) {
    return Response.json({ error: 'Order not found' }, { status: 404 })
  }

  const { data: items, error: itemsError } = await supabase
    .from('order_items')
    .select('item_name_snapshot, milk_choice, ice_level, unit_price_cents, quantity, line_total_cents')
    .eq('order_id', order.id)

  if (itemsError) {
    return Response.json({ error: 'Failed to load order items' }, { status: 500 })
  }

  return Response.json({
    id: order.id,
    order_number: order.order_number,
    lookup_code: weeklyCodeEnabled ? order.lookup_code : null,
    weekly_code_lookup_enabled: weeklyCodeEnabled,
    live_order_status_enabled: liveStatusEnabled,
    customer_name: order.customer_name,
    customer_note: order.customer_note,
    status: order.status,
    payment_status: order.payment_status,
    subtotal_cents: order.subtotal_cents,
    created_at: order.created_at,
    items: (items ?? []).map((item) => ({
      item_name: item.item_name_snapshot,
      milk_choice: item.milk_choice ?? null,
      ice_level: item.ice_level ?? null,
      unit_price_cents: item.unit_price_cents,
      quantity: item.quantity,
      line_total_cents: item.line_total_cents,
    })),
  })
}
