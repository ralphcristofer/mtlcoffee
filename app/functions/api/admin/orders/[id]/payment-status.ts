import { createClient } from '@supabase/supabase-js'
import {
  getStatusAfterFullPayment,
  getUpdateAfterPartialPayment,
  validateManualPaymentTransition,
} from '../../../../_lib/paymentState.ts'

interface Env {
  SUPABASE_URL: string
  SUPABASE_SERVICE_ROLE_KEY: string
}

export const onRequestPatch: PagesFunction<Env> = async (context) => {
  const { id } = context.params as { id: string }

  let body: { payment_status?: string; partial_amount_cents?: number }
  try {
    body = await context.request.json()
  } catch {
    return Response.json({ error: 'Invalid request body' }, { status: 400 })
  }

  const supabase = createClient(
    context.env.SUPABASE_URL,
    context.env.SUPABASE_SERVICE_ROLE_KEY
  )

  const { data: order, error: fetchError } = await supabase
    .from('orders')
    .select('id, status, payment_status, subtotal_cents, paid_cents, updated_at')
    .eq('id', id)
    .maybeSingle()

  if (fetchError || !order) {
    return Response.json({ error: 'Order not found' }, { status: 404 })
  }

  const amount = body.partial_amount_cents
  if (amount !== undefined && (!Number.isInteger(amount) || amount <= 0)) {
    return Response.json(
      { error: 'Partial payment amount must be greater than $0.00' },
      { status: 400 }
    )
  }

  const validation = validateManualPaymentTransition(
    order,
    amount !== undefined ? 'paid' : body.payment_status ?? ''
  )
  if (!validation.ok) {
    return Response.json({ error: validation.error }, { status: 400 })
  }

  const changes =
    amount !== undefined
      ? getUpdateAfterPartialPayment(order, amount)
      : {
          payment_status: 'paid',
          paid_cents: order.subtotal_cents,
          status: getStatusAfterFullPayment(order.status),
        }

  const { data: updated, error: updateError } = await supabase
    .from('orders')
    .update(changes)
    .eq('id', id)
    .eq('updated_at', order.updated_at)
    .select('id, status, payment_status, paid_cents, subtotal_cents, updated_at')
    .maybeSingle()

  if (!updateError && !updated) {
    return Response.json({ error: 'Order was modified concurrently. Please try again.' }, { status: 409 })
  }

  if (updateError || !updated) {
    return Response.json({ error: 'Failed to update payment status' }, { status: 500 })
  }

  return Response.json({ order: updated })
}
