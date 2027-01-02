import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { adminFetch } from '../../lib/api'
import { supabase } from '../../lib/supabase'
import {
  formatDateTime,
  formatItemModifiers,
  formatPrice,
  ICE_LEVELS,
  isIcedDrink,
} from '../../lib/format'
import { DrinkCustomizeModal, type CupModifiers } from '../../components/DrinkCustomizeModal'
import './OrdersPage.css'

interface SalesWeek {
  id: string
  week_label: string
  status: string
}

interface OrderItem {
  id: string
  item_name_snapshot: string
  milk_choice?: string | null
  ice_level?: string | null
  unit_price_cents: number
  quantity: number
  line_total_cents: number
}

interface AdminOrder {
  id: string
  order_number: string
  lookup_code: string
  customer_name: string
  customer_note: string | null
  internal_note: string | null
  status: 'new' | 'ready' | 'complete' | 'cancelled'
  payment_status: 'unpaid' | 'paid' | 'refunded'
  subtotal_cents: number
  paid_cents: number
  created_at: string
  sales_week_id: string
  order_items: OrderItem[]
}

type OrderTab = 'active' | 'unpaid' | 'paid' | 'cancelled'
type OrderSort =
  | 'oldest'
  | 'newest'
  | 'highest_total'
  | 'lowest_total'
  | 'highest_unpaid'
  | 'customer_az'

const SORT_OPTIONS: Array<{ value: OrderSort; label: string }> = [
  { value: 'oldest', label: 'Oldest First' },
  { value: 'newest', label: 'Newest First' },
  { value: 'highest_total', label: 'Highest Total' },
  { value: 'lowest_total', label: 'Lowest Total' },
  { value: 'highest_unpaid', label: 'Highest Unpaid Balance' },
  { value: 'customer_az', label: 'Customer Name (A–Z)' },
]

function getRemainingCents(order: AdminOrder): number {
  if (order.payment_status === 'paid' || order.status === 'cancelled') return 0
  return Math.max(0, order.subtotal_cents - (order.paid_cents ?? 0))
}

interface AdminModifierDraft {
  orderId: string
  item: OrderItem
  isIced: boolean
  applyToAll: boolean
  cups: CupModifiers[]
}

export function OrdersPage() {
  const [weeks, setWeeks] = useState<SalesWeek[]>([])
  const [selectedWeekId, setSelectedWeekId] = useState<string>('')
  const [selectedWeek, setSelectedWeek] = useState<SalesWeek | null>(null)
  const [orders, setOrders] = useState<AdminOrder[]>([])
  const [sortBy, setSortBy] = useState<OrderSort>('oldest')
  const [milkChoicesEnabled, setMilkChoicesEnabled] = useState(true)
  const [tab, setTab] = useState<OrderTab>('active')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  // Inline item edit state
  const [editingOrderId, setEditingOrderId] = useState<string | null>(null)
  const [editQuantities, setEditQuantities] = useState<Record<string, number>>({})
  const [modifierDraft, setModifierDraft] = useState<AdminModifierDraft | null>(null)

  // Inline partial payment state
  const [partialOrderId, setPartialOrderId] = useState<string | null>(null)
  const [partialAmountInput, setPartialAmountInput] = useState('')

  const interactionActiveRef = useRef(false)
  const pendingRealtimeSyncRef = useRef(false)
  const syncTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const loadOrders = useCallback(async (weekId?: string) => {
    try {
      const qs = weekId ? `?sales_week_id=${encodeURIComponent(weekId)}` : ''
      const res = await adminFetch(`/api/admin/orders${qs}`)
      const json = await res.json().catch(() => null)
      if (!res.ok) throw new Error(json?.error || 'Failed to load orders')
      setSelectedWeek(json.sales_week ?? null)
      setOrders(json.orders ?? [])
      setError(null)
      if (!weekId && json.sales_week?.id) {
        setSelectedWeekId(json.sales_week.id)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load orders')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    interactionActiveRef.current = Boolean(editingOrderId || partialOrderId || modifierDraft)
    if (!editingOrderId && !partialOrderId && !modifierDraft && pendingRealtimeSyncRef.current) {
      pendingRealtimeSyncRef.current = false
      void loadOrders(selectedWeekId || undefined)
    }
  }, [editingOrderId, partialOrderId, modifierDraft, loadOrders, selectedWeekId])

  useEffect(() => {
    let cancelled = false

    adminFetch('/api/admin/features')
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!cancelled && json) {
          if (typeof json.admin_oldest_first_enabled === 'boolean') {
            setSortBy(json.admin_oldest_first_enabled ? 'oldest' : 'newest')
          }
          if (typeof json.milk_choices_enabled === 'boolean') {
            setMilkChoicesEnabled(json.milk_choices_enabled)
          }
        }
      })
      .catch(() => {})

    adminFetch('/api/admin/sales-weeks')
      .then((res) => res.json())
      .then((json) => {
        if (!cancelled) setWeeks(json.sales_weeks ?? [])
      })
      .catch(() => {})

    adminFetch('/api/admin/orders')
      .then(async (res) => {
        const json = await res.json().catch(() => null)
        if (!res.ok) throw new Error(json?.error || 'Failed to load orders')
        return json
      })
      .then((json) => {
        if (!cancelled) {
          setSelectedWeek(json.sales_week ?? null)
          setOrders(json.orders ?? [])
          setError(null)
          if (json.sales_week?.id) setSelectedWeekId(json.sales_week.id)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load orders')
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [])

  // Automatic real-time synchronization via Supabase Realtime
  useEffect(() => {
    if (!selectedWeek?.id) return

    const scheduleAutoSync = () => {
      if (interactionActiveRef.current) {
        pendingRealtimeSyncRef.current = true
        return
      }
      if (syncTimeoutRef.current) clearTimeout(syncTimeoutRef.current)
      syncTimeoutRef.current = setTimeout(() => {
        syncTimeoutRef.current = null
        void loadOrders(selectedWeek.id)
      }, 350)
    }

    const channel = supabase
      .channel(`admin-orders-${selectedWeek.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'orders' }, scheduleAutoSync)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'orders' }, scheduleAutoSync)
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'orders' }, scheduleAutoSync)
      .subscribe()

    return () => {
      if (syncTimeoutRef.current) {
        clearTimeout(syncTimeoutRef.current)
        syncTimeoutRef.current = null
      }
      void supabase.removeChannel(channel)
    }
  }, [selectedWeek?.id, loadOrders])

  const counts = useMemo(() => {
    const active = orders.filter((o) => o.status === 'new' || o.status === 'ready').length
    const unpaid = orders.filter((o) => o.status !== 'cancelled' && o.payment_status === 'unpaid').length
    const paid = orders.filter((o) => o.status !== 'cancelled' && o.payment_status === 'paid').length
    const cancelled = orders.filter((o) => o.status === 'cancelled').length
    return { active, unpaid, paid, cancelled }
  }, [orders])

  const visibleOrders = useMemo(() => {
    const filtered =
      tab === 'active'
        ? orders.filter((o) => o.status === 'new' || o.status === 'ready')
        : tab === 'unpaid'
          ? orders.filter((o) => o.status !== 'cancelled' && o.payment_status === 'unpaid')
          : tab === 'paid'
            ? orders.filter((o) => o.status !== 'cancelled' && o.payment_status === 'paid')
            : orders.filter((o) => o.status === 'cancelled')

    return [...filtered].sort((a, b) => {
      const timeDiff = new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
      switch (sortBy) {
        case 'oldest':
          return timeDiff
        case 'newest':
          return -timeDiff
        case 'highest_total':
          return b.subtotal_cents - a.subtotal_cents || timeDiff
        case 'lowest_total':
          return a.subtotal_cents - b.subtotal_cents || timeDiff
        case 'highest_unpaid':
          return getRemainingCents(b) - getRemainingCents(a) || timeDiff
        case 'customer_az':
          return a.customer_name.localeCompare(b.customer_name) || timeDiff
      }
    })
  }, [orders, tab, sortBy])

  const isClosedWeek = selectedWeek?.status === 'closed'

  async function cancelOrder(order: AdminOrder) {
    const paidSoFar = order.payment_status === 'paid' ? order.subtotal_cents : (order.paid_cents ?? 0)
    const msg =
      paidSoFar > 0
        ? `Cancel order ${order.order_number}? ${formatPrice(paidSoFar)} was already paid and will be marked refunded (remember to refund customer).`
        : `Cancel order ${order.order_number}?`
    if (!window.confirm(msg)) return

    setBusyId(order.id)
    setError(null)
    try {
      const res = await adminFetch(`/api/admin/orders/${order.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'cancelled' }),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok) throw new Error(json?.error || 'Could not cancel order')
      setOrders((prev) =>
        prev.map((o) =>
          o.id === order.id
            ? { ...o, status: json.order.status, payment_status: json.order.payment_status }
            : o
        )
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not cancel order')
    } finally {
      setBusyId(null)
    }
  }

  async function recordFullPayment(order: AdminOrder) {
    setBusyId(order.id)
    setError(null)
    try {
      const res = await adminFetch(`/api/admin/orders/${order.id}/payment-status`, {
        method: 'PATCH',
        body: JSON.stringify({ payment_status: 'paid' }),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok) throw new Error(json?.error || 'Could not record full payment')
      setOrders((prev) =>
        prev.map((o) =>
          o.id === order.id
            ? {
                ...o,
                status: json.order.status,
                payment_status: json.order.payment_status,
                paid_cents: json.order.paid_cents,
              }
            : o
        )
      )
      if (partialOrderId === order.id) {
        setPartialOrderId(null)
        setPartialAmountInput('')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not record full payment')
    } finally {
      setBusyId(null)
    }
  }

  async function recordPartialPayment(order: AdminOrder) {
    const parsed = Number.parseFloat(partialAmountInput)
    if (Number.isNaN(parsed) || parsed <= 0) {
      setError('Enter a valid partial payment amount greater than $0.00.')
      return
    }
    const amountCents = Math.round(parsed * 100)
    const remainingCents = getRemainingCents(order)
    if (amountCents > remainingCents) {
      setError(`Amount exceeds remaining balance of ${formatPrice(remainingCents)}.`)
      return
    }

    setBusyId(order.id)
    setError(null)
    try {
      const res = await adminFetch(`/api/admin/orders/${order.id}/payment-status`, {
        method: 'PATCH',
        body: JSON.stringify({ partial_amount_cents: amountCents }),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok) throw new Error(json?.error || 'Could not record partial payment')
      setOrders((prev) =>
        prev.map((o) =>
          o.id === order.id
            ? {
                ...o,
                status: json.order.status,
                payment_status: json.order.payment_status,
                paid_cents: json.order.paid_cents,
              }
            : o
        )
      )
      setPartialOrderId(null)
      setPartialAmountInput('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not record partial payment')
    } finally {
      setBusyId(null)
    }
  }

  function startEditing(order: AdminOrder) {
    setPartialOrderId(null)
    const initial: Record<string, number> = {}
    for (const item of order.order_items) {
      initial[item.id] = item.quantity
    }
    setEditQuantities(initial)
    setEditingOrderId(order.id)
  }

  function openModifierEditor(order: AdminOrder, item: OrderItem) {
    const iced = isIcedDrink(item.item_name_snapshot)
    const count = Math.max(1, editQuantities[item.id] ?? item.quantity)
    setModifierDraft({
      orderId: order.id,
      item,
      isIced: iced,
      applyToAll: false,
      cups: Array.from({ length: count }, () => ({
        milk_choice: item.milk_choice ?? null,
        ice_level: iced ? (item.ice_level ?? ICE_LEVELS[0]) : null,
      })),
    })
  }

  function updateAdminDraftCup(index: number, patch: Partial<CupModifiers>) {
    setModifierDraft((prev) => {
      if (!prev) return prev
      if (prev.applyToAll) {
        return {
          ...prev,
          cups: prev.cups.map((cup) => ({ ...cup, ...patch })),
        }
      }
      const nextCups = [...prev.cups]
      nextCups[index] = { ...nextCups[index], ...patch }
      return { ...prev, cups: nextCups }
    })
  }

  function toggleAdminDraftApplyAll(checked: boolean) {
    setModifierDraft((prev) => {
      if (!prev) return prev
      if (checked) {
        const firstCup = prev.cups[0]
        return {
          ...prev,
          applyToAll: true,
          cups: prev.cups.map(() => ({ ...firstCup })),
        }
      }
      return { ...prev, applyToAll: false }
    })
  }

  async function saveAdminModifierDraft() {
    if (!modifierDraft) return
    const { orderId, item, cups } = modifierDraft

    setBusyId(orderId)
    setError(null)
    try {
      const res = await adminFetch(`/api/admin/orders/${orderId}/items`, {
        method: 'PATCH',
        body: JSON.stringify({
          replace_item: {
            id: item.id,
            cups,
          },
        }),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok) throw new Error(json?.error || 'Could not update item modifiers')

      const updatedItems = (json.items ?? []) as OrderItem[]
      setOrders((prev) =>
        prev.map((o) =>
          o.id === orderId
            ? {
                ...o,
                order_items: updatedItems,
                subtotal_cents: json.subtotal_cents,
                paid_cents: json.paid_cents ?? o.paid_cents,
                payment_status: json.payment_status ?? o.payment_status,
                status: json.status ?? o.status,
              }
            : o
        )
      )

      if (editingOrderId === orderId) {
        const refreshedQty: Record<string, number> = {}
        for (const row of updatedItems) {
          refreshedQty[row.id] = row.quantity
        }
        setEditQuantities(refreshedQty)
      }

      setModifierDraft(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update item modifiers')
    } finally {
      setBusyId(null)
    }
  }

  async function saveItemEdits(order: AdminOrder) {
    const payload = order.order_items.map((item) => ({
      id: item.id,
      quantity: editQuantities[item.id] ?? item.quantity,
    }))
    if (!payload.some((p) => p.quantity > 0)) {
      setError('At least one item must remain on the order.')
      return
    }

    setBusyId(order.id)
    setError(null)
    try {
      const res = await adminFetch(`/api/admin/orders/${order.id}/items`, {
        method: 'PATCH',
        body: JSON.stringify({ items: payload }),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok) throw new Error(json?.error || 'Could not save item changes')
      setOrders((prev) =>
        prev.map((o) =>
          o.id === order.id
            ? {
                ...o,
                order_items: json.items,
                subtotal_cents: json.subtotal_cents,
                paid_cents: json.paid_cents ?? o.paid_cents,
                payment_status: json.payment_status ?? o.payment_status,
                status: json.status ?? o.status,
              }
            : o
        )
      )
      setEditingOrderId(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save item changes')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="stack-lg">
      <div className="row-between">
        <div className="row">
          <h1>Orders</h1>
          <span className="badge badge-success">Live</span>
        </div>

        <div className="row">
          {weeks.length > 0 && (
            <select
              className="select"
              style={{ width: 'auto', minWidth: 190 }}
              aria-label="Sales week"
              value={selectedWeekId}
              onChange={(e) => {
                setSelectedWeekId(e.target.value)
                setLoading(true)
                void loadOrders(e.target.value)
              }}
            >
              {weeks.map((week) => (
                <option key={week.id} value={week.id}>
                  {week.week_label} ({week.status})
                </option>
              ))}
            </select>
          )}

          <select
            className="select"
            style={{ width: 'auto', minWidth: 185 }}
            aria-label="Sort orders"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as OrderSort)}
          >
            {SORT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                Sort: {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {isClosedWeek && (
        <div className="alert">
          Archived week ({selectedWeek?.week_label}). Item editing and cancellations are locked; unpaid balances can still be collected.
        </div>
      )}

      {error && <div className="alert alert-danger">{error}</div>}

      <div className="tabs">
        <button
          type="button"
          className={`tab-btn ${tab === 'active' ? 'active' : ''}`}
          onClick={() => setTab('active')}
        >
          Active ({counts.active})
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'unpaid' ? 'active' : ''}`}
          onClick={() => setTab('unpaid')}
        >
          Unpaid ({counts.unpaid})
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'paid' ? 'active' : ''}`}
          onClick={() => setTab('paid')}
        >
          Paid ({counts.paid})
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'cancelled' ? 'active' : ''}`}
          onClick={() => setTab('cancelled')}
        >
          Cancelled ({counts.cancelled})
        </button>
      </div>

      {loading ? (
        <p className="muted">Loading orders...</p>
      ) : visibleOrders.length === 0 ? (
        <div className="card">
          <p className="muted">No orders in this view.</p>
        </div>
      ) : (
        <div className="stack">
          {visibleOrders.map((order) => {
            const isEditing = editingOrderId === order.id
            const isEnteringPartial = partialOrderId === order.id
            const canModify =
              !isClosedWeek && order.status !== 'complete' && order.status !== 'cancelled'
            const canPay = order.status !== 'cancelled' && order.payment_status === 'unpaid'
            const remainingCents = getRemainingCents(order)
            const paidCents = order.paid_cents ?? 0
            const isBusy = busyId === order.id

            return (
              <article key={order.id} className="card order-grid">
                <div className="stack-sm">
                  <div className="mono muted" style={{ fontSize: '0.85rem' }}>
                    {order.order_number}
                  </div>
                  <h3>{order.customer_name}</h3>
                  <div className="row">
                    <span
                      className={`badge ${
                        order.status === 'complete'
                          ? 'badge-success'
                          : order.status === 'cancelled'
                            ? 'badge-danger'
                            : 'badge-warning'
                      }`}
                    >
                      {order.status === 'new' || order.status === 'ready' ? 'active' : order.status}
                    </span>
                    <span
                      className={`badge ${
                        order.payment_status === 'paid'
                          ? 'badge-success'
                          : order.payment_status === 'refunded'
                            ? 'badge-danger'
                            : paidCents > 0
                              ? 'badge-warning'
                              : ''
                      }`}
                    >
                      {order.payment_status === 'unpaid' && paidCents > 0
                        ? 'partial'
                        : order.payment_status}
                    </span>
                  </div>
                  {order.customer_note && (
                    <p className="muted" style={{ fontSize: '0.85rem' }}>
                      Note: {order.customer_note}
                    </p>
                  )}
                </div>

                <div className="stack-sm">
                  {order.order_items.map((item) => {
                    const qty = isEditing ? (editQuantities[item.id] ?? item.quantity) : item.quantity
                    return (
                      <div key={item.id} className="row-between" style={{ fontSize: '0.925rem' }}>
                        <span style={qty === 0 ? { textDecoration: 'line-through', opacity: 0.5 } : undefined}>
                          {qty} × {item.item_name_snapshot}
                          {formatItemModifiers(item.milk_choice, item.ice_level)}
                        </span>
                        {isEditing && (
                          <div className="row" style={{ gap: 6 }}>
                            {(milkChoicesEnabled || isIcedDrink(item.item_name_snapshot)) && qty > 0 && (
                              <button
                                type="button"
                                className="btn btn-sm"
                                disabled={isBusy}
                                onClick={() => openModifierEditor(order, item)}
                              >
                                Options
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() =>
                                setEditQuantities((prev) => ({
                                  ...prev,
                                  [item.id]: Math.max(0, (prev[item.id] ?? item.quantity) - 1),
                                }))
                              }
                            >
                              −
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() =>
                                setEditQuantities((prev) => ({
                                  ...prev,
                                  [item.id]: Math.min(99, (prev[item.id] ?? item.quantity) + 1),
                                }))
                              }
                            >
                              +
                            </button>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>

                <div className="stack-sm">
                  <strong className="mono" style={{ fontSize: '1.05rem' }}>
                    {formatPrice(order.subtotal_cents)}
                  </strong>
                  {paidCents > 0 && order.payment_status === 'unpaid' && (
                    <div className="muted" style={{ fontSize: '0.82rem' }}>
                      Paid {formatPrice(paidCents)} · Bal {formatPrice(remainingCents)}
                    </div>
                  )}
                  <span className="muted" style={{ fontSize: '0.85rem' }}>
                    {formatDateTime(order.created_at)}
                  </span>
                </div>

                <div className="order-actions">
                  {isEditing ? (
                    <>
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        disabled={isBusy}
                        onClick={() => void saveItemEdits(order)}
                      >
                        Save Items
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={isBusy}
                        onClick={() => setEditingOrderId(null)}
                      >
                        Cancel Edit
                      </button>
                    </>
                  ) : isEnteringPartial ? (
                    <div className="partial-pay-box stack-sm">
                      <span className="muted" style={{ fontSize: '0.8rem' }}>
                        Balance due: {formatPrice(remainingCents)}
                      </span>
                      <div className="row" style={{ gap: 6 }}>
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          max={(remainingCents / 100).toFixed(2)}
                          className="input mono partial-pay-input"
                          placeholder="Amount $"
                          aria-label="Partial payment amount"
                          value={partialAmountInput}
                          onChange={(e) => setPartialAmountInput(e.target.value)}
                        />
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          disabled={isBusy}
                          onClick={() => void recordPartialPayment(order)}
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={isBusy}
                          onClick={() => {
                            setPartialOrderId(null)
                            setPartialAmountInput('')
                          }}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      {canModify && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={isBusy}
                          onClick={() => startEditing(order)}
                        >
                          Edit Items
                        </button>
                      )}
                      {canPay && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={isBusy}
                          onClick={() => {
                            setEditingOrderId(null)
                            setPartialOrderId(order.id)
                            setPartialAmountInput('')
                          }}
                        >
                          Paid Partial
                        </button>
                      )}
                      {canPay && (
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          disabled={isBusy}
                          onClick={() => void recordFullPayment(order)}
                        >
                          Paid Full
                        </button>
                      )}
                      {canModify && (
                        <button
                          type="button"
                          className="btn btn-sm btn-danger"
                          disabled={isBusy}
                          onClick={() => void cancelOrder(order)}
                        >
                          Cancel
                        </button>
                      )}
                    </>
                  )}
                </div>
              </article>
            )
          })}
        </div>
      )}

      {modifierDraft && (
        <DrinkCustomizeModal
          itemName={modifierDraft.item.item_name_snapshot}
          unitPriceCents={modifierDraft.item.unit_price_cents}
          isIced={modifierDraft.isIced}
          milkChoicesEnabled={milkChoicesEnabled}
          cups={modifierDraft.cups}
          applyToAll={modifierDraft.applyToAll}
          confirmLabel="Save Options"
          saving={busyId === modifierDraft.orderId}
          onToggleApplyToAll={toggleAdminDraftApplyAll}
          onUpdateCup={updateAdminDraftCup}
          onCancel={() => setModifierDraft(null)}
          onConfirm={() => void saveAdminModifierDraft()}
        />
      )}
    </div>
  )
}
