import { createClient } from '@supabase/supabase-js'

interface Env {
  SUPABASE_URL: string
  SUPABASE_SERVICE_ROLE_KEY: string
}

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const { id } = context.params as { id: string }

  const supabase = createClient(
    context.env.SUPABASE_URL,
    context.env.SUPABASE_SERVICE_ROLE_KEY
  )

  const { data: order, error } = await supabase
    .from('orders')
    .select(`
      id, order_number, lookup_code, customer_name, customer_note, internal_note,
      status, payment_status, subtotal_cents, created_at, updated_at, sales_week_id,
      sales_weeks(id, week_label, status),
      order_items(id, menu_item_id, item_name_snapshot, milk_choice, ice_level, unit_price_cents, quantity, line_total_cents)
    `)
    .eq('id', id)
    .maybeSingle()

  if (error || !order) {
    return Response.json({ error: 'Order not found' }, { status: 404 })
  }

  return Response.json({ order })
}

export const onRequestPatch: PagesFunction<Env> = async (context) => {
  const { id } = context.params as { id: string }

  let body: { internal_note?: string | null }
  try {
    body = await context.request.json()
  } catch {
    return Response.json({ error: 'Invalid request body' }, { status: 400 })
  }

  const note =
    typeof body.internal_note === 'string' ? body.internal_note.trim() : null

  if (note && note.length > 1000) {
    return Response.json({ error: 'Internal note must be 1000 characters or fewer' }, { status: 400 })
  }

  const supabase = createClient(
    context.env.SUPABASE_URL,
    context.env.SUPABASE_SERVICE_ROLE_KEY
  )

  const { data, error } = await supabase
    .from('orders')
    .update({ internal_note: note || null })
    .eq('id', id)
    .select('id, internal_note, updated_at')
    .maybeSingle()

  if (error || !data) {
    return Response.json({ error: 'Failed to save note' }, { status: 500 })
  }

  return Response.json({ order: data })
}
