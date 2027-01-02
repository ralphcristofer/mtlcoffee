import { createClient } from '@supabase/supabase-js'

interface Env {
  SUPABASE_URL: string
  SUPABASE_SERVICE_ROLE_KEY: string
}

interface ReplaceItemRequest {
  id: string
  cups: Array<{
    milk_choice?: string | null
    ice_level?: string | null
  }>
}

interface PatchItemsBody {
  items?: Array<{ id: string; quantity: number }>
  replace_item?: ReplaceItemRequest
}

interface ExistingOrderItemRow {
  id: string
  menu_item_id: string
  item_name_snapshot: string
  milk_choice: string | null
  ice_level: string | null
  unit_price_cents: number
  quantity: number
  menu_items: { category: string | null } | { category: string | null }[] | null
}

const ALLOWED_MILK_CHOICES = new Set(['Whole Milk', 'Oat Milk', 'Half n Half'])
const ALLOWED_ICE_LEVELS = new Set(['Regular Ice', 'Less Ice'])

export const onRequestPatch: PagesFunction<Env> = async (context) => {
  const { id } = context.params as { id: string }

  let body: PatchItemsBody
  try {
    body = await context.request.json()
  } catch {
    return Response.json({ error: 'Invalid request body' }, { status: 400 })
  }

  const supabase = createClient(
    context.env.SUPABASE_URL,
    context.env.SUPABASE_SERVICE_ROLE_KEY
  )

  const { data: order, error: orderError } = await supabase
    .from('orders')
    .select(`
      id, status, payment_status, paid_cents, sales_weeks(status),
      order_items(id, menu_item_id, item_name_snapshot, milk_choice, ice_level, unit_price_cents, quantity, menu_items(category))
    `)
    .eq('id', id)
    .maybeSingle()

  if (orderError || !order) {
    return Response.json({ error: 'Order not found' }, { status: 404 })
  }

  if (order.status === 'complete' || order.status === 'cancelled') {
    return Response.json(
      { error: 'Cannot edit items on a completed or cancelled order' },
      { status: 400 }
    )
  }

  const week = Array.isArray(order.sales_weeks) ? order.sales_weeks[0] : order.sales_weeks
  if (week && week.status === 'closed') {
    return Response.json({ error: 'Cannot edit items on a closed sales week' }, { status: 400 })
  }

  const orderItems = (order.order_items ?? []) as unknown as ExistingOrderItemRow[]

  if (body.replace_item) {
    const { id: targetItemId, cups } = body.replace_item
    if (!targetItemId || !Array.isArray(cups) || cups.length === 0 || cups.length > 99) {
      return Response.json({ error: 'Invalid modifier update payload' }, { status: 400 })
    }

    const targetRow = orderItems.find((item) => item.id === targetItemId)
    if (!targetRow) {
      return Response.json({ error: 'Order item not found' }, { status: 404 })
    }

    const rel = Array.isArray(targetRow.menu_items)
      ? targetRow.menu_items[0]
      : targetRow.menu_items
    const isIced =
      (rel?.category ?? '').toLowerCase().includes('iced') ||
      /\biced\b/i.test(targetRow.item_name_snapshot) ||
      targetRow.item_name_snapshot.toLowerCase().includes('cold brew')

    // Group incoming cups by (milk_choice, ice_level)
    const grouped = new Map<
      string,
      { milk_choice: string | null; ice_level: string | null; quantity: number }
    >()

    for (const cup of cups) {
      let milkChoice: string | null = null
      if (typeof cup.milk_choice === 'string' && cup.milk_choice.trim()) {
        const normalizedMilk = cup.milk_choice.trim()
        if (!ALLOWED_MILK_CHOICES.has(normalizedMilk)) {
          return Response.json({ error: `Invalid milk choice: ${normalizedMilk}` }, { status: 400 })
        }
        milkChoice = normalizedMilk
      }

      let iceLevel: string | null = null
      if (isIced) {
        if (typeof cup.ice_level === 'string' && cup.ice_level.trim()) {
          const normalizedIce = cup.ice_level.trim()
          if (!ALLOWED_ICE_LEVELS.has(normalizedIce)) {
            return Response.json({ error: `Invalid ice level: ${normalizedIce}` }, { status: 400 })
          }
          iceLevel = normalizedIce
        } else {
          iceLevel = 'Regular Ice'
        }
      }

      const key = `${milkChoice ?? ''}::${iceLevel ?? ''}`
      const existing = grouped.get(key)
      if (existing) {
        existing.quantity += 1
      } else {
        grouped.set(key, { milk_choice: milkChoice, ice_level: iceLevel, quantity: 1 })
      }
    }

    // Remove the replaced row first, then merge into matching sibling rows or insert new rows
    const { error: deleteErr } = await supabase
      .from('order_items')
      .delete()
      .eq('id', targetItemId)
      .eq('order_id', id)

    if (deleteErr) {
      return Response.json({ error: 'Failed to update order item modifiers' }, { status: 500 })
    }

    const otherRows = orderItems.filter((item) => item.id !== targetItemId)

    for (const entry of grouped.values()) {
      const sibling = otherRows.find(
        (row) =>
          row.menu_item_id === targetRow.menu_item_id &&
          row.unit_price_cents === targetRow.unit_price_cents &&
          (row.milk_choice ?? null) === entry.milk_choice &&
          (row.ice_level ?? null) === entry.ice_level
      )

      if (sibling) {
        const nextQty = Math.min(99, sibling.quantity + entry.quantity)
        const { error: mergeErr } = await supabase
          .from('order_items')
          .update({
            quantity: nextQty,
            line_total_cents: sibling.unit_price_cents * nextQty,
          })
          .eq('id', sibling.id)
          .eq('order_id', id)

        if (mergeErr) {
          return Response.json({ error: 'Failed to merge modified order items' }, { status: 500 })
        }
      } else {
        const { error: insertErr } = await supabase.from('order_items').insert({
          order_id: id,
          menu_item_id: targetRow.menu_item_id,
          item_name_snapshot: targetRow.item_name_snapshot,
          milk_choice: entry.milk_choice,
          ice_level: entry.ice_level,
          unit_price_cents: targetRow.unit_price_cents,
          quantity: entry.quantity,
          line_total_cents: targetRow.unit_price_cents * entry.quantity,
        })

        if (insertErr) {
          return Response.json({ error: 'Failed to save modified order items' }, { status: 500 })
        }
      }
    }
  } else {
    if (!Array.isArray(body.items) || body.items.length === 0) {
      return Response.json({ error: 'Items list is required' }, { status: 400 })
    }

    for (const item of body.items) {
      if (!item?.id || !Number.isInteger(item.quantity) || item.quantity < 0 || item.quantity > 99) {
        return Response.json(
          { error: 'Quantity must be an integer between 0 and 99' },
          { status: 400 }
        )
      }
    }

    const remaining = body.items.filter((i) => i.quantity > 0)
    if (remaining.length === 0) {
      return Response.json({ error: 'At least one item must remain on the order' }, { status: 400 })
    }

    const existingItems = new Map(orderItems.map((item) => [item.id, item.unit_price_cents]))

    for (const item of body.items) {
      if (!existingItems.has(item.id)) {
        return Response.json({ error: 'Order item not found' }, { status: 400 })
      }
    }

    for (const item of body.items) {
      if (item.quantity === 0) {
        await supabase.from('order_items').delete().eq('id', item.id).eq('order_id', id)
      } else {
        const unitPrice = existingItems.get(item.id) ?? 0
        await supabase
          .from('order_items')
          .update({
            quantity: item.quantity,
            line_total_cents: unitPrice * item.quantity,
          })
          .eq('id', item.id)
          .eq('order_id', id)
      }
    }
  }

  const { data: refreshedItems, error: itemsError } = await supabase
    .from('order_items')
    .select('id, menu_item_id, item_name_snapshot, milk_choice, ice_level, unit_price_cents, quantity, line_total_cents')
    .eq('order_id', id)

  if (itemsError || !refreshedItems) {
    return Response.json({ error: 'Failed to reload updated items' }, { status: 500 })
  }

  const subtotalCents = refreshedItems.reduce((sum, item) => sum + item.line_total_cents, 0)
  const currentPaidCents = order.paid_cents ?? 0
  const nextPaidCents = Math.min(currentPaidCents, subtotalCents)
  const becameFullyPaid = currentPaidCents > 0 && nextPaidCents >= subtotalCents

  const orderUpdate: Record<string, unknown> = {
    subtotal_cents: subtotalCents,
    paid_cents: nextPaidCents,
  }
  if (becameFullyPaid) {
    orderUpdate.payment_status = 'paid'
    orderUpdate.status = 'complete'
  }

  const { data: updatedOrder, error: subtotalError } = await supabase
    .from('orders')
    .update(orderUpdate)
    .eq('id', id)
    .select('status, payment_status, paid_cents, subtotal_cents')
    .single()

  if (subtotalError) {
    return Response.json({ error: 'Failed to update order subtotal' }, { status: 500 })
  }

  return Response.json({
    items: refreshedItems,
    subtotal_cents: updatedOrder.subtotal_cents,
    paid_cents: updatedOrder.paid_cents,
    payment_status: updatedOrder.payment_status,
    status: updatedOrder.status,
  })
}
