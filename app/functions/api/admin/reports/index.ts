import { createClient } from '@supabase/supabase-js'

interface Env {
  SUPABASE_URL: string
  SUPABASE_SERVICE_ROLE_KEY: string
}

interface OrderRow {
  id: string
  order_number: string
  customer_name: string
  status: string
  payment_status: string
  subtotal_cents: number
  paid_cents: number | null
  created_at: string
  internal_note: string | null
  sales_weeks?: { status: string } | { status: string }[] | null
  order_items: Array<{
    id: string
    item_name_snapshot: string
    milk_choice?: string | null
    ice_level?: string | null
    unit_price_cents: number
    quantity: number
    line_total_cents: number
  }>
}

function escapeCsv(value: string | number | null | undefined): string {
  const str = value == null ? '' : String(value)
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

function centsToDollars(cents: number): string {
  return (cents / 100).toFixed(2)
}

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const url = new URL(context.request.url)
  const type = url.searchParams.get('type') || 'week'
  const format = url.searchParams.get('format') || 'json'

  const supabase = createClient(
    context.env.SUPABASE_URL,
    context.env.SUPABASE_SERVICE_ROLE_KEY
  )

  let query = supabase
    .from('orders')
    .select(`
      id, order_number, customer_name, status, payment_status, subtotal_cents, paid_cents, created_at, internal_note,
      sales_weeks(status),
      order_items(id, item_name_snapshot, milk_choice, ice_level, unit_price_cents, quantity, line_total_cents)
    `)
    .order('created_at', { ascending: false })

  let expensesQuery = supabase.from('expenses').select('price_cents')

  let rangeLabel = ''

  if (type === 'week') {
    const weekId = url.searchParams.get('id')
    if (!weekId) {
      return Response.json({ error: 'id is required for weekly report' }, { status: 400 })
    }
    const { data: week } = await supabase
      .from('sales_weeks')
      .select('id, week_label')
      .eq('id', weekId)
      .maybeSingle()
    if (!week) {
      return Response.json({ error: 'Sales week not found' }, { status: 404 })
    }
    rangeLabel = week.week_label
    query = query.eq('sales_week_id', week.id)
    expensesQuery = expensesQuery.eq('sales_week_id', week.id)
  } else if (type === 'month') {
    const month = url.searchParams.get('month')
    if (!month || !/^\d{4}-\d{2}$/.test(month)) {
      return Response.json({ error: 'month (YYYY-MM) is required' }, { status: 400 })
    }
    const [yearStr, monthStr] = month.split('-')
    const year = Number(yearStr)
    const monthIndex = Number(monthStr) - 1
    const startIso = new Date(Date.UTC(year, monthIndex, 1, 5, 0, 0)).toISOString()
    const endIso = new Date(Date.UTC(year, monthIndex + 1, 1, 5, 0, 0)).toISOString()
    rangeLabel = month
    query = query.gte('created_at', startIso).lt('created_at', endIso)
    expensesQuery = expensesQuery.gte('created_at', startIso).lt('created_at', endIso)
  } else if (type === 'year') {
    const yearParam = url.searchParams.get('year')
    if (!yearParam || !/^\d{4}$/.test(yearParam)) {
      return Response.json({ error: 'year (YYYY) is required' }, { status: 400 })
    }
    const year = Number(yearParam)
    const startIso = new Date(Date.UTC(year, 0, 1, 5, 0, 0)).toISOString()
    const endIso = new Date(Date.UTC(year + 1, 0, 1, 5, 0, 0)).toISOString()
    rangeLabel = yearParam
    query = query.gte('created_at', startIso).lt('created_at', endIso)
    expensesQuery = expensesQuery.gte('created_at', startIso).lt('created_at', endIso)
  } else {
    return Response.json({ error: 'Invalid report type' }, { status: 400 })
  }

  const [{ data, error }, { data: expenseRows }] = await Promise.all([query, expensesQuery])
  if (error) {
    return Response.json({ error: 'Failed to generate report' }, { status: 500 })
  }

  const orders = (data ?? []) as OrderRow[]
  const totalExpensesCents = (expenseRows ?? []).reduce(
    (sum, row) => sum + (row.price_cents ?? 0),
    0
  )

  if (format === 'csv') {
    const header = [
      'order_number',
      'created_at',
      'customer_name',
      'status',
      'payment_status',
      'subtotal',
      'items',
      'internal_note',
    ].join(',')

    const lines = orders.map((order) => {
      const itemsText = (order.order_items ?? [])
        .map((i) => {
          const mods = [i.milk_choice, i.ice_level].filter(Boolean).join(', ')
          return mods
            ? `${i.quantity}x ${i.item_name_snapshot} (${mods})`
            : `${i.quantity}x ${i.item_name_snapshot}`
        })
        .join('; ')
      return [
        escapeCsv(order.order_number),
        escapeCsv(order.created_at),
        escapeCsv(order.customer_name),
        escapeCsv(order.status),
        escapeCsv(order.payment_status),
        escapeCsv(centsToDollars(order.subtotal_cents)),
        escapeCsv(itemsText),
        escapeCsv(order.internal_note),
      ].join(',')
    })

    return new Response([header, ...lines].join('\r\n'), {
      headers: {
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': `attachment; filename="mtlcoffee-report-${type}-${rangeLabel.replace(/[^a-zA-Z0-9_-]/g, '_')}.csv"`,
      },
    })
  }

  const activeOrders = orders.filter((o) => o.status !== 'cancelled')
  const paidOrders = activeOrders.filter((o) => o.payment_status === 'paid')
  const cancelledCount = orders.length - activeOrders.length
  const grossOrdersCents = activeOrders.reduce((sum, o) => sum + o.subtotal_cents, 0)
  const paidSalesCents = activeOrders.reduce(
    (sum, o) => sum + (o.payment_status === 'paid' ? o.subtotal_cents : (o.paid_cents ?? 0)),
    0
  )
  const unpaidSalesCents = Math.max(0, grossOrdersCents - paidSalesCents)
  const unpaidOrders = activeOrders.filter((o) => o.payment_status === 'unpaid')
  const uniqueCustomers = new Set(activeOrders.map((o) => o.customer_name.trim().toLowerCase()))

  let totalItemsOrdered = 0
  for (const order of activeOrders) {
    for (const item of order.order_items ?? []) {
      totalItemsOrdered += item.quantity
    }
  }

  // Top Items uses paid orders only so revenue reconciles with Total Sales
  const itemTotals = new Map<string, { name: string; quantity: number; revenue_cents: number }>()

  for (const order of paidOrders) {
    for (const item of order.order_items ?? []) {
      const existing = itemTotals.get(item.item_name_snapshot)
      if (existing) {
        existing.quantity += item.quantity
        existing.revenue_cents += item.line_total_cents
      } else {
        itemTotals.set(item.item_name_snapshot, {
          name: item.item_name_snapshot,
          quantity: item.quantity,
          revenue_cents: item.line_total_cents,
        })
      }
    }
  }

  const topItems = Array.from(itemTotals.values()).sort(
    (a, b) => b.quantity - a.quantity || b.revenue_cents - a.revenue_cents
  )

  return Response.json({
    range_label: rangeLabel,
    total_sales_cents: paidSalesCents,
    total_expenses_cents: totalExpensesCents,
    net_sales_cents: paidSalesCents - totalExpensesCents,
    paid_sales_cents: paidSalesCents,
    unpaid_sales_cents: unpaidSalesCents,
    order_count: activeOrders.length,
    paid_order_count: paidOrders.length,
    cancelled_count: cancelledCount,
    customer_count: uniqueCustomers.size,
    total_items_ordered: totalItemsOrdered,
    top_items: topItems,
    unpaid_orders: unpaidOrders.map((o) => {
      const weekRel = Array.isArray(o.sales_weeks) ? o.sales_weeks[0] : o.sales_weeks
      return {
        id: o.id,
        order_number: o.order_number,
        customer_name: o.customer_name,
        status: o.status,
        sales_week_status: weekRel?.status ?? 'open',
        subtotal_cents: o.subtotal_cents,
        paid_cents: o.paid_cents ?? 0,
        created_at: o.created_at,
        items: o.order_items ?? [],
      }
    }),
  })
}
