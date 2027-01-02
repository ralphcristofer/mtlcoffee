import { createClient } from '@supabase/supabase-js'

interface Env {
  SUPABASE_URL: string
  SUPABASE_SERVICE_ROLE_KEY: string
}

interface KpiOrderRow {
  id: string
  status: string
  payment_status: string
  subtotal_cents: number
  paid_cents: number | null
  created_at: string
  sales_week_id: string
  order_items: Array<{
    item_name_snapshot: string
    quantity: number
    line_total_cents: number
    menu_items: { category: string | null } | { category: string | null }[] | null
  }>
}

function getMonthBounds(monthKey: string) {
  const [yearStr, monthStr] = monthKey.split('-')
  const year = Number(yearStr)
  const monthIdx = Number(monthStr) - 1
  const start = new Date(Date.UTC(year, monthIdx, 1, 5, 0, 0))
  const end = new Date(Date.UTC(year, monthIdx + 1, 1, 5, 0, 0))
  const prevStart = new Date(Date.UTC(year, monthIdx - 1, 1, 5, 0, 0))
  return {
    startIso: start.toISOString(),
    endIso: end.toISOString(),
    prevStartIso: prevStart.toISOString(),
  }
}

function summarize(orders: KpiOrderRow[]) {
  const active = orders.filter((o) => o.status !== 'cancelled')
  const paidOrders = active.filter((o) => o.payment_status === 'paid')
  const grossOrdersCents = active.reduce((sum, o) => sum + o.subtotal_cents, 0)
  const paidSalesCents = active.reduce(
    (sum, o) => sum + (o.payment_status === 'paid' ? o.subtotal_cents : (o.paid_cents ?? 0)),
    0
  )
  const unpaidSalesCents = Math.max(0, grossOrdersCents - paidSalesCents)
  const orderCount = paidOrders.length
  const unpaidOrderCount = active.length - paidOrders.length
  const cancelledCount = orders.length - active.length
  const avgOrderCents = orderCount > 0 ? Math.round(paidSalesCents / orderCount) : 0

  let totalItems = 0
  const categoryMap = new Map<string, { category: string; quantity: number; revenue_cents: number }>()
  const itemMap = new Map<string, { name: string; category: string; quantity: number; revenue_cents: number }>()

  for (const order of paidOrders) {
    for (const item of order.order_items ?? []) {
      totalItems += item.quantity
      const rel = Array.isArray(item.menu_items) ? item.menu_items[0] : item.menu_items
      const category = rel?.category || 'OTHERS'

      const catEntry = categoryMap.get(category)
      if (catEntry) {
        catEntry.quantity += item.quantity
        catEntry.revenue_cents += item.line_total_cents
      } else {
        categoryMap.set(category, {
          category,
          quantity: item.quantity,
          revenue_cents: item.line_total_cents,
        })
      }

      const itemEntry = itemMap.get(item.item_name_snapshot)
      if (itemEntry) {
        itemEntry.quantity += item.quantity
        itemEntry.revenue_cents += item.line_total_cents
      } else {
        itemMap.set(item.item_name_snapshot, {
          name: item.item_name_snapshot,
          category,
          quantity: item.quantity,
          revenue_cents: item.line_total_cents,
        })
      }
    }
  }

  return {
    total_sales_cents: paidSalesCents,
    paid_sales_cents: paidSalesCents,
    unpaid_sales_cents: unpaidSalesCents,
    order_count: orderCount,
    unpaid_order_count: unpaidOrderCount,
    cancelled_count: cancelledCount,
    avg_order_cents: avgOrderCents,
    total_items: totalItems,
    categories: Array.from(categoryMap.values()).sort(
      (a, b) => b.revenue_cents - a.revenue_cents
    ),
    top_items: Array.from(itemMap.values())
      .sort((a, b) => b.quantity - a.quantity || b.revenue_cents - a.revenue_cents)
      .slice(0, 10),
  }
}

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const url = new URL(context.request.url)
  const now = new Date()
  const defaultMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
  const month = url.searchParams.get('month') || defaultMonth

  if (!/^\d{4}-\d{2}$/.test(month)) {
    return Response.json({ error: 'month must be in YYYY-MM format' }, { status: 400 })
  }

  const supabase = createClient(
    context.env.SUPABASE_URL,
    context.env.SUPABASE_SERVICE_ROLE_KEY
  )

  // If non-super user requests KPI while disabled, reject cleanly
  if (context.data.role !== 'super') {
    const { data: settings } = await supabase
      .from('store_settings')
      .select('admin_kpi_tab_enabled')
      .eq('id', true)
      .maybeSingle()

    if (settings?.admin_kpi_tab_enabled === false) {
      return Response.json({ error: 'KPI tab is currently disabled' }, { status: 403 })
    }
  }

  const { startIso, endIso, prevStartIso } = getMonthBounds(month)

  const [currentRes, prevRes] = await Promise.all([
    supabase
      .from('orders')
      .select(`
        id, status, payment_status, subtotal_cents, paid_cents, created_at, sales_week_id,
        order_items(item_name_snapshot, quantity, line_total_cents, menu_items(category))
      `)
      .gte('created_at', startIso)
      .lt('created_at', endIso),
    supabase
      .from('orders')
      .select(`
        id, status, payment_status, subtotal_cents, paid_cents, created_at, sales_week_id,
        order_items(item_name_snapshot, quantity, line_total_cents, menu_items(category))
      `)
      .gte('created_at', prevStartIso)
      .lt('created_at', startIso),
  ])

  if (currentRes.error || prevRes.error) {
    return Response.json({ error: 'Failed to load KPI data' }, { status: 500 })
  }

  const current = summarize((currentRes.data ?? []) as unknown as KpiOrderRow[])
  const previous = summarize((prevRes.data ?? []) as unknown as KpiOrderRow[])

  return Response.json({
    month,
    current,
    previous: {
      total_sales_cents: previous.total_sales_cents,
      order_count: previous.order_count,
      avg_order_cents: previous.avg_order_cents,
      total_items: previous.total_items,
    },
  })
}
