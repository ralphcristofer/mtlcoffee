import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { ensureCurrentSalesWeek } from '../../../_lib/currentSalesWeek.ts'

interface Env {
  SUPABASE_URL: string
  SUPABASE_SERVICE_ROLE_KEY: string
}

interface OrderRequestItem {
  menu_item_id: string
  quantity: number
  milk_choice?: string | null
  ice_level?: string | null
}

const ALLOWED_MILK_CHOICES = new Set(['Whole Milk', 'Oat Milk', 'Half n Half'])
const ALLOWED_ICE_LEVELS = new Set(['Regular Ice', 'Less Ice'])

interface OrderRequest {
  customer_name: string
  qr_code: string
  items: OrderRequestItem[]
  customer_note?: string
  idempotency_key?: string
}

const LOOKUP_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

function getTodayDateString(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Montreal',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

function generateLookupCode(): string {
  let code = ''
  for (let i = 0; i < 4; i += 1) {
    code += LOOKUP_ALPHABET[Math.floor(Math.random() * LOOKUP_ALPHABET.length)]
  }
  return code
}

function buildRequestFingerprint(
  customerName: string,
  qrCode: string,
  items: Array<{
    menu_item_id: string
    quantity: number
    milk_choice: string | null
    ice_level: string | null
  }>
): string {
  const normalized = [...items]
    .sort((a, b) =>
      `${a.menu_item_id}:${a.milk_choice ?? ''}:${a.ice_level ?? ''}`.localeCompare(
        `${b.menu_item_id}:${b.milk_choice ?? ''}:${b.ice_level ?? ''}`
      )
    )
    .map(
      (item) =>
        `${item.menu_item_id}:${item.milk_choice ?? ''}:${item.ice_level ?? ''}:${item.quantity}`
    )
    .join('|')
  return `${customerName.toLowerCase()}::${qrCode.toLowerCase()}::${normalized}`
}

async function loadOrderPayload(
  supabase: SupabaseClient,
  orderId: string,
  includeLookupCode: boolean
) {
  const { data: order } = await supabase
    .from('orders')
    .select('id, order_number, lookup_code, customer_name, customer_note, status, payment_status, subtotal_cents, created_at')
    .eq('id', orderId)
    .maybeSingle()

  if (!order) return null

  const { data: items } = await supabase
    .from('order_items')
    .select('item_name_snapshot, milk_choice, ice_level, unit_price_cents, quantity, line_total_cents')
    .eq('order_id', orderId)

  return {
    order_number: order.order_number,
    lookup_code: includeLookupCode ? order.lookup_code : null,
    weekly_code_lookup_enabled: includeLookupCode,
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
  }
}

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const supabase = createClient(
    context.env.SUPABASE_URL,
    context.env.SUPABASE_SERVICE_ROLE_KEY
  )

  const [settingsResult, weekResult] = await Promise.all([
    supabase
      .from('store_settings')
      .select('live_order_status_enabled')
      .eq('id', true)
      .maybeSingle(),
    ensureCurrentSalesWeek(supabase),
  ])

  if (settingsResult.data?.live_order_status_enabled === false) {
    return Response.json({ error: 'Live order status is currently disabled' }, { status: 403 })
  }

  if (weekResult.error) {
    return Response.json({ error: 'Failed to load sales week' }, { status: 500 })
  }

  if (!weekResult.salesWeek) {
    return Response.json({ sales_week: null, orders: [] })
  }

  const { data: orders, error } = await supabase
    .from('orders')
    .select(`
      id, order_number, customer_name, status, subtotal_cents, created_at,
      order_items(id, item_name_snapshot, milk_choice, ice_level, unit_price_cents, quantity, line_total_cents)
    `)
    .eq('sales_week_id', weekResult.salesWeek.id)
    .in('status', ['new', 'ready'])
    .order('created_at', { ascending: true })

  if (error) {
    return Response.json({ error: 'Failed to load live orders' }, { status: 500 })
  }

  return Response.json({
    sales_week: {
      id: weekResult.salesWeek.id,
      week_label: weekResult.salesWeek.week_label,
    },
    orders: orders ?? [],
  })
}

export const onRequestPost: PagesFunction<Env> = async (context) => {
  let body: OrderRequest
  try {
    body = await context.request.json()
  } catch {
    return Response.json({ error: 'Invalid request body' }, { status: 400 })
  }

  const customerName = typeof body.customer_name === 'string' ? body.customer_name.trim() : ''
  const qrCode = typeof body.qr_code === 'string' ? body.qr_code.trim() : ''
  const customerNote = typeof body.customer_note === 'string' ? body.customer_note.trim() : ''
  const idempotencyKey =
    typeof body.idempotency_key === 'string' && body.idempotency_key.trim()
      ? body.idempotency_key.trim()
      : null

  if (!customerName) {
    return Response.json({ error: 'Customer name is required' }, { status: 400 })
  }
  if (!qrCode) {
    return Response.json({ error: 'QR code is required' }, { status: 400 })
  }
  if (customerNote.length > 500) {
    return Response.json({ error: 'Note must be 500 characters or fewer' }, { status: 400 })
  }
  if (!Array.isArray(body.items) || body.items.length === 0) {
    return Response.json({ error: 'Cart cannot be empty' }, { status: 400 })
  }

  const supabase = createClient(
    context.env.SUPABASE_URL,
    context.env.SUPABASE_SERVICE_ROLE_KEY
  )

  const { data: storeSettings } = await supabase
    .from('store_settings')
    .select('weekly_code_lookup_enabled, milk_choices_enabled')
    .eq('id', true)
    .maybeSingle()

  const weeklyCodeEnabled = storeSettings?.weekly_code_lookup_enabled === true
  const milkChoicesEnabled = storeSettings?.milk_choices_enabled !== false

  // Merge duplicate (item + milk_choice + ice_level) entries safely
  const merged = new Map<
    string,
    { menu_item_id: string; milk_choice: string | null; ice_level: string | null; quantity: number }
  >()
  for (const item of body.items) {
    if (!item?.menu_item_id || typeof item.quantity !== 'number') {
      return Response.json({ error: 'Invalid item in cart' }, { status: 400 })
    }
    if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 99) {
      return Response.json({ error: 'Quantity must be between 1 and 99' }, { status: 400 })
    }

    let milkChoice: string | null = null
    if (milkChoicesEnabled && typeof item.milk_choice === 'string' && item.milk_choice.trim()) {
      const normalizedMilk = item.milk_choice.trim()
      if (!ALLOWED_MILK_CHOICES.has(normalizedMilk)) {
        return Response.json({ error: `Invalid milk choice: ${normalizedMilk}` }, { status: 400 })
      }
      milkChoice = normalizedMilk
    }

    let iceLevel: string | null = null
    if (typeof item.ice_level === 'string' && item.ice_level.trim()) {
      const normalizedIce = item.ice_level.trim()
      if (!ALLOWED_ICE_LEVELS.has(normalizedIce)) {
        return Response.json({ error: `Invalid ice level: ${normalizedIce}` }, { status: 400 })
      }
      iceLevel = normalizedIce
    }

    const key = `${item.menu_item_id}::${milkChoice ?? ''}::${iceLevel ?? ''}`
    const existing = merged.get(key)
    const nextQty = (existing?.quantity ?? 0) + item.quantity
    if (nextQty > 99) {
      return Response.json({ error: 'Quantity per item cannot exceed 99' }, { status: 400 })
    }
    merged.set(key, {
      menu_item_id: item.menu_item_id,
      milk_choice: milkChoice,
      ice_level: iceLevel,
      quantity: nextQty,
    })
  }

  const normalizedItems = Array.from(merged.values())
  const fingerprint = buildRequestFingerprint(customerName, qrCode, normalizedItems)

  if (idempotencyKey) {
    const { data: existing } = await supabase
      .from('orders')
      .select('id, request_fingerprint')
      .eq('idempotency_key', idempotencyKey)
      .maybeSingle()

    if (existing) {
      if (existing.request_fingerprint && existing.request_fingerprint !== fingerprint) {
        return Response.json(
          { error: 'Idempotency key was already used for a different order' },
          { status: 409 }
        )
      }
      const payload = await loadOrderPayload(supabase, existing.id, weeklyCodeEnabled)
      if (payload) {
        return Response.json(payload, { status: 200 })
      }
    }
  }

  const uniqueMenuItemIds = Array.from(new Set(normalizedItems.map((i) => i.menu_item_id)))
  const [qrResult, weekResult, menuResult] = await Promise.all([
    supabase
      .from('qr_targets')
      .select('id, is_active')
      .eq('code', qrCode)
      .maybeSingle(),
    ensureCurrentSalesWeek(supabase),
    supabase
      .from('menu_items')
      .select('id, category, name, price_cents, is_active')
      .in('id', uniqueMenuItemIds),
  ])

  if (qrResult.error || !qrResult.data) {
    return Response.json({ error: 'Invalid QR code' }, { status: 404 })
  }
  if (!qrResult.data.is_active) {
    return Response.json({ error: 'This QR code is inactive' }, { status: 403 })
  }
  if (weekResult.error || !weekResult.salesWeek) {
    return Response.json({ error: 'Ordering is not open right now' }, { status: 409 })
  }
  if (menuResult.error || !menuResult.data) {
    return Response.json({ error: 'Failed to load menu items' }, { status: 500 })
  }

  const menuMap = new Map(menuResult.data.map((m) => [m.id, m]))
  let subtotalCents = 0
  const itemRows: Array<{
    menu_item_id: string
    item_name_snapshot: string
    milk_choice: string | null
    ice_level: string | null
    unit_price_cents: number
    quantity: number
    line_total_cents: number
  }> = []

  for (const reqItem of normalizedItems) {
    const dbItem = menuMap.get(reqItem.menu_item_id)
    if (!dbItem) {
      return Response.json({ error: 'Menu item not found' }, { status: 400 })
    }
    if (!dbItem.is_active) {
      return Response.json({ error: `${dbItem.name} is no longer available` }, { status: 409 })
    }
    const isIced =
      (dbItem.category ?? '').toLowerCase().includes('iced') ||
      /\biced\b/i.test(dbItem.name) ||
      dbItem.name.toLowerCase().includes('cold brew')
    const lineTotal = dbItem.price_cents * reqItem.quantity
    subtotalCents += lineTotal
    itemRows.push({
      menu_item_id: dbItem.id,
      item_name_snapshot: dbItem.name,
      milk_choice: reqItem.milk_choice,
      ice_level: isIced ? (reqItem.ice_level ?? 'Regular Ice') : null,
      unit_price_cents: dbItem.price_cents,
      quantity: reqItem.quantity,
      line_total_cents: lineTotal,
    })
  }

  const todayStr = getTodayDateString()
  const { data: lastOrder } = await supabase
    .from('orders')
    .select('order_number')
    .like('order_number', `${todayStr}-%`)
    .order('order_number', { ascending: false })
    .limit(1)
    .maybeSingle()

  let seq = 1
  if (lastOrder) {
    const parts = lastOrder.order_number.split('-')
    const parsed = parseInt(parts[parts.length - 1], 10)
    if (!Number.isNaN(parsed)) seq = parsed + 1
  }

  let createdOrder: { id: string } | null = null
  let lastError: { code?: string; message?: string } | null = null

  for (let attempt = 0; attempt < 10; attempt += 1) {
    const orderNumber = `${todayStr}-${String(seq + attempt).padStart(3, '0')}`
    const { data, error } = await supabase
      .from('orders')
      .insert({
        order_number: orderNumber,
        lookup_code: generateLookupCode(),
        customer_name: customerName,
        customer_note: customerNote || null,
        qr_target_id: qrResult.data.id,
        sales_week_id: weekResult.salesWeek.id,
        status: 'new',
        payment_status: 'unpaid',
        subtotal_cents: subtotalCents,
        idempotency_key: idempotencyKey,
        request_fingerprint: fingerprint,
      })
      .select('id')
      .single()

    if (!error && data) {
      createdOrder = data
      break
    }

    lastError = error
    if (error?.code !== '23505') {
      break
    }
  }

  if (!createdOrder) {
    return Response.json(
      { error: 'Failed to create order', detail: lastError?.message },
      { status: 500 }
    )
  }

  const { error: itemsError } = await supabase.from('order_items').insert(
    itemRows.map((row) => ({
      ...row,
      order_id: createdOrder.id,
    }))
  )

  if (itemsError) {
    await supabase.from('orders').delete().eq('id', createdOrder.id)
    return Response.json({ error: 'Failed to save order items' }, { status: 500 })
  }

  const payload = await loadOrderPayload(supabase, createdOrder.id, weeklyCodeEnabled)
  if (!payload) {
    return Response.json({ error: 'Order created but failed to load receipt' }, { status: 500 })
  }

  return Response.json(payload, { status: 201 })
}
