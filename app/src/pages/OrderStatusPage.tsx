import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { formatDateTime, formatItemModifiers, formatPrice } from '../lib/format'
import { useScopedTheme } from '../lib/useScopedTheme'
import './OrderStatusPage.css'

interface OrderItem {
  item_name: string
  milk_choice?: string | null
  ice_level?: string | null
  unit_price_cents: number
  quantity: number
  line_total_cents: number
}

interface TrackedOrder {
  id?: string
  order_number: string
  lookup_code: string | null
  weekly_code_lookup_enabled?: boolean
  live_order_status_enabled?: boolean
  customer_name: string
  customer_note?: string | null
  status: string
  payment_status: string
  subtotal_cents: number
  created_at: string
  items: OrderItem[]
}

function statusBadgeClass(status: string): string {
  if (status === 'ready' || status === 'complete') return 'badge badge-success'
  if (status === 'cancelled') return 'badge badge-danger'
  return 'badge badge-warning'
}

export function OrderStatusPage() {
  useScopedTheme('customer', 'light')
  const { orderNumber } = useParams<{ orderNumber?: string }>()
  const location = useLocation()
  const navigate = useNavigate()
  const initialOrder = (location.state as { initialOrder?: TrackedOrder } | null)?.initialOrder ?? null

  const [lookupInput, setLookupInput] = useState(orderNumber ?? '')
  const [fetchedFor, setFetchedFor] = useState<string | null>(
    initialOrder && orderNumber && initialOrder.order_number === orderNumber ? orderNumber : null
  )
  const [order, setOrder] = useState<TrackedOrder | null>(
    initialOrder && initialOrder.order_number === orderNumber ? initialOrder : null
  )
  const [weeklyCodeEnabled, setWeeklyCodeEnabled] = useState(
    initialOrder?.weekly_code_lookup_enabled === true
  )
  const [liveStatusEnabled, setLiveStatusEnabled] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  const activeOrder = orderNumber ? order : null
  const activeError = orderNumber ? error : null
  const loading = Boolean(orderNumber && fetchedFor !== orderNumber)

  useEffect(() => {
    let cancelled = false
    fetch('/api/public/store')
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!cancelled && json) {
          if (typeof json.weekly_code_lookup_enabled === 'boolean') {
            setWeeklyCodeEnabled(json.weekly_code_lookup_enabled)
          }
          if (typeof json.live_order_status_enabled === 'boolean') {
            setLiveStatusEnabled(json.live_order_status_enabled)
          }
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!orderNumber) return

    let cancelled = false

    fetch(`/api/public/orders/${encodeURIComponent(orderNumber)}`)
      .then(async (res) => {
        const json = await res.json().catch(() => null)
        if (!res.ok) throw new Error(json?.error || 'Order not found')
        return json as TrackedOrder
      })
      .then((data) => {
        if (!cancelled) {
          setOrder(data)
          setError(null)
          setLookupInput(data.order_number)
          if (typeof data.weekly_code_lookup_enabled === 'boolean') {
            setWeeklyCodeEnabled(data.weekly_code_lookup_enabled)
          }
          setFetchedFor(orderNumber)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setOrder(null)
          setError(err instanceof Error ? err.message : 'Order not found')
          setFetchedFor(orderNumber)
        }
      })

    return () => {
      cancelled = true
    }
  }, [orderNumber])

  useEffect(() => {
    if (!order?.order_number) return

    const channel = supabase
      .channel(`order-status-${order.order_number}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'orders',
          filter: `order_number=eq.${order.order_number}`,
        },
        (payload) => {
          const updated = payload.new as {
            status?: string
            payment_status?: string
            subtotal_cents?: number
          }
          setOrder((prev) =>
            prev
              ? {
                  ...prev,
                  status: updated.status ?? prev.status,
                  payment_status: updated.payment_status ?? prev.payment_status,
                  subtotal_cents: updated.subtotal_cents ?? prev.subtotal_cents,
                }
              : prev
          )
        }
      )
      .subscribe()

    return () => {
      void supabase.removeChannel(channel)
    }
  }, [order?.order_number])

  function handleSearch(event: React.FormEvent) {
    event.preventDefault()
    const trimmed = lookupInput.trim()
    if (!trimmed) return
    navigate(`/order-status/${encodeURIComponent(trimmed)}`)
  }

  async function copyCode() {
    if (!activeOrder?.lookup_code) return
    try {
      await navigator.clipboard.writeText(activeOrder.lookup_code)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      // Clipboard unavailable
    }
  }

  return (
    <div className="page-container stack-lg">
      <header className="row-between">
        <h1>{activeOrder ? 'Your Receipt' : 'Order Status'}</h1>
        <div className="row">
          {liveStatusEnabled && (
            <Link to="/live-orders" className="btn btn-sm">
              Live Orders
            </Link>
          )}
          <Link to="/q/main" className="btn btn-sm">
            Menu
          </Link>
        </div>
      </header>

      {loading && <p className="muted">Loading order...</p>}
      {activeError && <div className="alert alert-danger">{activeError}</div>}

      {activeOrder && (
        <section className="card stack">
          <div className="row-between">
            <div>
              <p className="muted" style={{ fontSize: '0.85rem' }}>Order</p>
              <h2 className="mono">{activeOrder.order_number}</h2>
            </div>
            <span className={statusBadgeClass(activeOrder.status)}>
              {activeOrder.status === 'new' || activeOrder.status === 'ready'
                ? 'active'
                : activeOrder.status}
            </span>
          </div>

          <div className="row-between status-meta">
            <span><strong>Customer:</strong> {activeOrder.customer_name}</span>
            <span className="muted">{formatDateTime(activeOrder.created_at)}</span>
          </div>

          {activeOrder.customer_note && (
            <p className="muted">
              <strong>Note:</strong> {activeOrder.customer_note}
            </p>
          )}

          <div className="stack-sm">
            {activeOrder.items.map((item, idx) => (
              <div key={`${item.item_name}-${idx}`} className="row-between status-line">
                <span>
                  {item.quantity} × {item.item_name}
                  {formatItemModifiers(item.milk_choice, item.ice_level)}
                </span>
                <span className="mono">{formatPrice(item.line_total_cents)}</span>
              </div>
            ))}
            <div className="row-between status-total">
              <strong>Total</strong>
              <strong className="mono">{formatPrice(activeOrder.subtotal_cents)}</strong>
            </div>
          </div>

          {weeklyCodeEnabled && activeOrder.lookup_code && (
            <div className="code-box row-between">
              <div>
                <div className="muted" style={{ fontSize: '0.8rem' }}>Weekly Lookup Code</div>
                <div className="mono code-value">{activeOrder.lookup_code}</div>
              </div>
              <button type="button" className="btn btn-sm" onClick={copyCode}>
                {copied ? 'Copied' : 'Copy Code'}
              </button>
            </div>
          )}

          <p className="muted" style={{ fontSize: '0.85rem' }}>
            Status updates automatically in real time.
          </p>
        </section>
      )}

      {weeklyCodeEnabled ? (
        <form className="card stack" onSubmit={handleSearch}>
          <h2>Find Order</h2>
          <div className="field">
            <label htmlFor="order-lookup">Order Number or 4-Character Code</label>
            <input
              id="order-lookup"
              className="input mono"
              type="text"
              placeholder="e.g. 2027-01-02-001 or AB3K"
              value={lookupInput}
              onChange={(e) => setLookupInput(e.target.value)}
            />
          </div>
          <div className="row-between">
            <Link to="/q/main" className="btn">Back to Menu</Link>
            <button type="submit" className="btn btn-primary">Look Up Order</button>
          </div>
        </form>
      ) : (
        !activeOrder && (
          <div className="card stack">
            <h2>Weekly Code Lookup Disabled</h2>
            <p className="muted">
              Check your order in the Live Order Status queue instead.
            </p>
            <div className="row">
              {liveStatusEnabled && (
                <Link to="/live-orders" className="btn btn-primary">
                  View Live Order Status
                </Link>
              )}
              <Link to="/q/main" className="btn">
                Back to Menu
              </Link>
            </div>
          </div>
        )
      )}
    </div>
  )
}
