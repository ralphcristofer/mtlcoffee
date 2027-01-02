export type OrderStatus = 'new' | 'ready' | 'complete' | 'cancelled'
export type PaymentStatus = 'unpaid' | 'paid' | 'refunded'

export interface OrderState {
  status: string
  payment_status: string
  paid_cents?: number | null
}

export interface PartialPaymentOrderState extends OrderState {
  subtotal_cents: number
  paid_cents: number | null
}

type ValidationResult = { ok: true } | { ok: false; error: string }

export interface PartialPaymentUpdate {
  paid_cents: number
  payment_status?: string
  status?: string
}

const VALID_STATUS_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  new: ['ready', 'complete', 'cancelled'],
  ready: ['complete', 'cancelled'],
  complete: [],
  cancelled: [],
}

export function validateOrderStatusTransition(
  currentStatus: string,
  nextStatus: string
): ValidationResult {
  const allowed = VALID_STATUS_TRANSITIONS[currentStatus as OrderStatus]
  if (!allowed || !allowed.includes(nextStatus as OrderStatus)) {
    return {
      ok: false,
      error: `Cannot change status from '${currentStatus}' to '${nextStatus}'`,
    }
  }
  return { ok: true }
}

export function getPaymentStatusForStatusChange(
  currentPaymentStatus: string,
  nextStatus: string,
  paidCents = 0
): string {
  if (nextStatus === 'cancelled' && (currentPaymentStatus === 'paid' || paidCents > 0)) {
    return 'refunded'
  }
  return currentPaymentStatus
}

export function getStatusAfterFullPayment(currentStatus: string): string {
  if (currentStatus === 'new' || currentStatus === 'ready') {
    return 'complete'
  }
  return currentStatus
}

export function getUpdateAfterPartialPayment(
  order: PartialPaymentOrderState,
  amountCents: number
): PartialPaymentUpdate {
  const currentPaidCents = order.paid_cents ?? 0
  const remaining = Math.max(0, order.subtotal_cents - currentPaidCents)
  const applied = Math.min(amountCents, remaining)
  const nextPaidCents = currentPaidCents + applied
  const fullyPaid = nextPaidCents >= order.subtotal_cents

  const update: PartialPaymentUpdate = {
    paid_cents: fullyPaid ? order.subtotal_cents : nextPaidCents,
  }

  if (fullyPaid) {
    update.payment_status = 'paid'
    const nextStatus = getStatusAfterFullPayment(order.status)
    if (nextStatus !== order.status) {
      update.status = nextStatus
    }
  }

  return update
}

export function validateManualPaymentTransition(
  order: OrderState,
  nextPaymentStatus: string
): ValidationResult {
  if (nextPaymentStatus !== 'paid') {
    return { ok: false, error: 'Only "paid" is accepted for payment updates.' }
  }
  if (order.status === 'cancelled') {
    return { ok: false, error: 'Cannot record payment for a cancelled order.' }
  }
  if (order.payment_status !== 'unpaid') {
    return {
      ok: false,
      error: `Payment status is already '${order.payment_status}'.`,
    }
  }
  return { ok: true }
}
