import { createClient } from '@supabase/supabase-js'

interface Env {
  SUPABASE_URL: string
  SUPABASE_SERVICE_ROLE_KEY: string
}

interface ChartOrderRow {
  id: string
  status: string
  payment_status: string
  subtotal_cents: number
  paid_cents: number | null
  created_at: string
  order_items: Array<{
    item_name_snapshot: string
    milk_choice: string | null
    quantity: number
    line_total_cents: number
    menu_items: { category: string | null } | { category: string | null }[] | null
  }>
}

const KNOWN_CATEGORIES = ['COFFEE', 'MATCHALOVERS', 'CHOCO-BLISS', 'OTHERS'] as const
const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function normalizeCategory(category?: string | null): string {
  const upper = (category ?? '').trim().toUpperCase()
  return (KNOWN_CATEGORIES as readonly string[]).includes(upper) ? upper : 'OTHERS'
}

function getMontrealParts(iso: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Montreal',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hour12: false,
  }).formatToParts(new Date(iso))

  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00'
  const rawHour = Number(get('hour'))
  return {
    year: Number(get('year')),
    month: Number(get('month')),
    day: Number(get('day')),
    hour: rawHour === 24 ? 0 : rawHour,
  }
}

function formatHourLabel(hour: number): string {
  if (hour === 0) return '12 AM'
  if (hour < 12) return `${hour} AM`
  if (hour === 12) return '12 PM'
  return `${hour - 12} PM`
}

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const url = new URL(context.request.url)
  const rawType = url.searchParams.get('type')
  const rangeType: 'week' | 'month' | 'year' =
    rawType === 'week' ? 'week' : rawType === 'year' ? 'year' : 'month'

  const supabase = createClient(
    context.env.SUPABASE_URL,
    context.env.SUPABASE_SERVICE_ROLE_KEY
  )

  if (context.data.role !== 'super') {
    const { data: settings } = await supabase
      .from('store_settings')
      .select('admin_charts_tab_enabled')
      .eq('id', true)
      .maybeSingle()

    if (settings?.admin_charts_tab_enabled === false) {
      return Response.json({ error: 'Charts tab is currently disabled' }, { status: 403 })
    }
  }

  let rangeLabel = ''
  let daysInMonth = 31
  let weekStartDate: string | null = null

  let query = supabase
    .from('orders')
    .select(`
      id, status, payment_status, subtotal_cents, paid_cents, created_at,
      order_items(item_name_snapshot, milk_choice, quantity, line_total_cents, menu_items(category))
    `)

  if (rangeType === 'week') {
    const weekId = url.searchParams.get('id')
    if (!weekId) {
      return Response.json({ error: 'id is required for weekly charts' }, { status: 400 })
    }
    const { data: week } = await supabase
      .from('sales_weeks')
      .select('id, week_label, start_date')
      .eq('id', weekId)
      .maybeSingle()

    if (!week) {
      return Response.json({ error: 'Sales week not found' }, { status: 404 })
    }
    rangeLabel = week.week_label
    weekStartDate = week.start_date
    query = query.eq('sales_week_id', week.id)
  } else if (rangeType === 'year') {
    const yearParam = url.searchParams.get('year') || String(new Date().getFullYear())
    if (!/^\d{4}$/.test(yearParam)) {
      return Response.json({ error: 'year must be YYYY' }, { status: 400 })
    }
    const year = Number(yearParam)
    const startIso = new Date(Date.UTC(year, 0, 1, 5, 0, 0)).toISOString()
    const endIso = new Date(Date.UTC(year + 1, 0, 1, 5, 0, 0)).toISOString()
    rangeLabel = yearParam
    query = query.gte('created_at', startIso).lt('created_at', endIso)
  } else {
    const now = new Date()
    const defaultMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
    const monthParam = url.searchParams.get('month') || defaultMonth
    if (!/^\d{4}-\d{2}$/.test(monthParam)) {
      return Response.json({ error: 'month must be YYYY-MM' }, { status: 400 })
    }
    const [yearStr, monthStr] = monthParam.split('-')
    const year = Number(yearStr)
    const monthIdx = Number(monthStr) - 1
    daysInMonth = new Date(Date.UTC(year, monthIdx + 1, 0)).getUTCDate()
    const startIso = new Date(Date.UTC(year, monthIdx, 1, 5, 0, 0)).toISOString()
    const endIso = new Date(Date.UTC(year, monthIdx + 1, 1, 5, 0, 0)).toISOString()
    rangeLabel = monthParam
    query = query.gte('created_at', startIso).lt('created_at', endIso)
  }

  const { data, error } = await query

  if (error) {
    return Response.json({ error: 'Failed to load chart data' }, { status: 500 })
  }

  const activeOrders = ((data ?? []) as unknown as ChartOrderRow[]).filter(
    (o) => o.status !== 'cancelled'
  )

  const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

  // 1. Timeline series (Sun-Sat for week, daily for month, monthly for year)
  const timelineBuckets =
    rangeType === 'week'
      ? WEEKDAY_LABELS.map((label, idx) => ({
          key: String(idx),
          label,
          orders: 0,
          sales_cents: 0,
        }))
      : rangeType === 'year'
        ? MONTH_LABELS.map((label, idx) => ({
            key: String(idx + 1),
            label,
            orders: 0,
            sales_cents: 0,
          }))
        : Array.from({ length: daysInMonth }, (_, idx) => ({
            key: String(idx + 1),
            label: String(idx + 1),
            orders: 0,
            sales_cents: 0,
          }))

  // 2. Peak hours (0..23)
  const hourCounts = new Array<number>(24).fill(0)

  // 3. Category breakdown
  const categoryTotals = new Map<string, { category: string; quantity: number; revenue_cents: number }>(
    KNOWN_CATEGORIES.map((cat) => [cat, { category: cat, quantity: 0, revenue_cents: 0 }])
  )

  // 4. Top drinks & milk mix
  const drinkTotals = new Map<string, { name: string; quantity: number; revenue_cents: number }>()
  const milkTotals = new Map<string, number>([
    ['Whole Milk', 0],
    ['Oat Milk', 0],
    ['Half n Half', 0],
    ['No Milk', 0],
  ])

  let totalItems = 0
  let totalPaidItems = 0
  let totalPaidSalesCents = 0
  let totalGrossOrdersCents = 0

  const weekStartMs = weekStartDate
    ? Date.UTC(
        Number(weekStartDate.slice(0, 4)),
        Number(weekStartDate.slice(5, 7)) - 1,
        Number(weekStartDate.slice(8, 10))
      )
    : null

  for (const order of activeOrders) {
    const isPaid = order.payment_status === 'paid'
    const collectedCents = isPaid ? order.subtotal_cents : (order.paid_cents ?? 0)
    totalPaidSalesCents += collectedCents
    totalGrossOrdersCents += order.subtotal_cents

    const parts = getMontrealParts(order.created_at)
    let bucketIndex = -1
    if (rangeType === 'week') {
      if (weekStartMs !== null) {
        const orderDayMs = Date.UTC(parts.year, parts.month - 1, parts.day)
        const diffDays = Math.round((orderDayMs - weekStartMs) / 86_400_000)
        bucketIndex = diffDays >= 0 && diffDays < 7 ? diffDays : new Date(orderDayMs).getUTCDay()
      } else {
        bucketIndex = new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay()
      }
    } else if (rangeType === 'year') {
      bucketIndex = parts.month - 1
    } else {
      bucketIndex = parts.day - 1
    }

    if (bucketIndex >= 0 && bucketIndex < timelineBuckets.length) {
      timelineBuckets[bucketIndex].orders += 1
      timelineBuckets[bucketIndex].sales_cents += collectedCents
    }

    if (parts.hour >= 0 && parts.hour < 24) {
      hourCounts[parts.hour] += 1
    }

    for (const item of order.order_items ?? []) {
      totalItems += item.quantity

      // Milk mix tracks all active drinks made (for inventory planning)
      const milkKey = item.milk_choice && milkTotals.has(item.milk_choice)
        ? item.milk_choice
        : 'No Milk'
      milkTotals.set(milkKey, (milkTotals.get(milkKey) ?? 0) + item.quantity)

      // Category & Top Drinks revenue track paid orders only to reconcile with Total Sales
      if (isPaid) {
        totalPaidItems += item.quantity
        const rel = Array.isArray(item.menu_items) ? item.menu_items[0] : item.menu_items
        const category = normalizeCategory(rel?.category)

        const catRow = categoryTotals.get(category)!
        catRow.quantity += item.quantity
        catRow.revenue_cents += item.line_total_cents

        const drinkRow = drinkTotals.get(item.item_name_snapshot)
        if (drinkRow) {
          drinkRow.quantity += item.quantity
          drinkRow.revenue_cents += item.line_total_cents
        } else {
          drinkTotals.set(item.item_name_snapshot, {
            name: item.item_name_snapshot,
            quantity: item.quantity,
            revenue_cents: item.line_total_cents,
          })
        }
      }
    }
  }

  // Build peak hours window covering all active hours (default 7 AM - 7 PM if empty)
  let minHour = 23
  let maxHour = 0
  for (let h = 0; h < 24; h += 1) {
    if (hourCounts[h] > 0) {
      if (h < minHour) minHour = h
      if (h > maxHour) maxHour = h
    }
  }
  if (minHour > maxHour) {
    minHour = 8
    maxHour = 18
  } else {
    minHour = Math.max(0, Math.min(minHour, 8))
    maxHour = Math.min(23, Math.max(maxHour, 18))
  }

  const peakHours = []
  for (let h = minHour; h <= maxHour; h += 1) {
    peakHours.push({
      hour: h,
      label: formatHourLabel(h),
      orders: hourCounts[h],
    })
  }

  const categories = Array.from(categoryTotals.values()).map((c) => ({
    ...c,
    share_pct: totalPaidItems > 0 ? Math.round((c.quantity / totalPaidItems) * 100) : 0,
  }))

  const topDrinks = Array.from(drinkTotals.values())
    .sort((a, b) => b.quantity - a.quantity || b.revenue_cents - a.revenue_cents)
    .slice(0, 6)

  const milkMix = Array.from(milkTotals.entries()).map(([label, quantity]) => ({
    label,
    quantity,
    share_pct: totalItems > 0 ? Math.round((quantity / totalItems) * 100) : 0,
  }))

  return Response.json({
    range_type: rangeType,
    range_label: rangeLabel,
    total_orders: activeOrders.length,
    total_sales_cents: totalPaidSalesCents,
    unpaid_sales_cents: Math.max(0, totalGrossOrdersCents - totalPaidSalesCents),
    total_items: totalItems,
    total_paid_items: totalPaidItems,
    timeline: timelineBuckets,
    categories,
    peak_hours: peakHours,
    top_drinks: topDrinks,
    milk_mix: milkMix,
  })
}
