import { createClient } from '@supabase/supabase-js'
import { ensureCurrentSalesWeek } from '../../../_lib/currentSalesWeek.ts'

interface Env {
  SUPABASE_URL: string
  SUPABASE_SERVICE_ROLE_KEY: string
}

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const url = new URL(context.request.url)
  const requestedWeekId = url.searchParams.get('sales_week_id')

  const supabase = createClient(
    context.env.SUPABASE_URL,
    context.env.SUPABASE_SERVICE_ROLE_KEY
  )

  let salesWeek: { id: string; week_label: string; status: string } | null = null

  if (requestedWeekId) {
    const { data, error } = await supabase
      .from('sales_weeks')
      .select('id, week_label, status')
      .eq('id', requestedWeekId)
      .maybeSingle()

    if (error || !data) {
      return Response.json({ error: 'Sales week not found' }, { status: 404 })
    }
    salesWeek = data
  } else {
    const current = await ensureCurrentSalesWeek(supabase)
    if (current.error) {
      return Response.json({ error: current.error }, { status: 500 })
    }
    salesWeek = current.salesWeek
  }

  if (!salesWeek) {
    return Response.json({ sales_week: null, orders: [] })
  }

  const { data: orders, error: ordersError } = await supabase
    .from('orders')
    .select(`
      id, order_number, lookup_code, customer_name, customer_note, internal_note,
      status, payment_status, subtotal_cents, paid_cents, created_at, updated_at, sales_week_id,
      order_items(id, menu_item_id, item_name_snapshot, milk_choice, ice_level, unit_price_cents, quantity, line_total_cents)
    `)
    .eq('sales_week_id', salesWeek.id)
    .order('created_at', { ascending: false })

  if (ordersError) {
    return Response.json({ error: 'Failed to load orders' }, { status: 500 })
  }

  return Response.json({
    sales_week: salesWeek,
    orders: orders ?? [],
  })
}
