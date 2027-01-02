import { createClient } from '@supabase/supabase-js'
import {
  getPaymentStatusForStatusChange,
  validateOrderStatusTransition,
} from '../../../../_lib/paymentState.ts'

interface Env {
  SUPABASE_URL: string
  SUPABASE_SERVICE_ROLE_KEY: string
}

export const onRequestPatch: PagesFunction<Env> = async (context) => {
  const { id } = context.params as { id: string }

  let body: { status?: string }
  try {
    body = await context.request.json()
  } catch {
    return Response.json({ error: 'Invalid request body' }, { status: 400 })
  }

  const nextStatus = typeof body.status === 'string' ? body.status : ''
  if (!nextStatus) {
    return Response.json({ error: 'Status is required' }, { status: 400 })
  }

  const supabase = createClient(
    context.env.SUPABASE_URL,
    context.env.SUPABASE_SERVICE_ROLE_KEY
  )

  const { data: order, error: fetchError } = await supabase
    .from('orders')
    .select('id, status, payment_status, paid_cents, sales_weeks(status)')
    .eq('id', id)
    .maybeSingle()

  if (fetchError || !order) {
    return Response.json({ error: 'Order not found' }, { status: 404 })
  }

  const week = Array.isArray(order.sales_weeks) ? order.sales_weeks[0] : order.sales_weeks
  if (week && week.status === 'closed') {
    return Response.json(
      { error: 'Cannot change order status on a closed sales week' },
      { status: 400 }
    )
  }

  const transition = validateOrderStatusTransition(order.status, nextStatus)
  if (!transition.ok) {
    return Response.json({ error: transition.error }, { status: 400 })
  }

  const nextPaymentStatus = getPaymentStatusForStatusChange(
    order.payment_status,
    nextStatus,
    order.paid_cents ?? 0
  )

  const { data: updated, error: updateError } = await supabase
    .from('orders')
    .update({ status: nextStatus, payment_status: nextPaymentStatus })
    .eq('id', id)
    .select('id, status, payment_status, paid_cents, updated_at')
    .single()

  if (updateError) {
    return Response.json({ error: 'Failed to update order status' }, { status: 500 })
  }

  return Response.json({ order: updated })
}
