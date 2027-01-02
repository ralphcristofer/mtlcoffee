import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { formatDateTime, formatItemModifiers, formatPrice } from '../lib/format'
import { useScopedTheme } from '../lib/useScopedTheme'

interface PublicOrderItem {
  id: string
  item_name_snapshot: string
  milk_choice?: string | null
  ice_level?: string | null
  unit_price_cents: number
  quantity: number
  line_total_cents: number
}

interface PublicLiveOrder {
  id: string
  order_number: string
  customer_name: string
  status: string
  subtotal_cents: number
  created_at: string
  order_items: PublicOrderItem[]
}

interface CurrentOrdersPageProps {
  embedded?: boolean
}

export function CurrentOrdersPage({ embedded = false }: CurrentOrdersPageProps) {
  useScopedTheme('customer', 'light', !embedded)
  const [orders, setOrders] = useState<PublicLiveOrder[]>([])
  const [weekLabel, setWeekLabel] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const syncTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const loadOrders = useCallback(async () => {
    try {
      const res = await fetch('/api/public/orders')
      const json = await res.json().catch(() => null)
      if (!res.ok) throw new Error(json?.error || 'Could not load live orders')
      setOrders(json.orders ?? [])
      setWeekLabel(json.sales_week?.week_label ?? null)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load live orders')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    fetch('/api/public/orders')
      .then(async (res) => {
        const json = await res.json().catch(() => null)
        if (!res.ok) throw new Error(json?.error || 'Could not load live orders')
        return json
      })
      .then((json) => {
        if (!cancelled) {
          setOrders(json.orders ?? [])
          setWeekLabel(json.sales_week?.week_label ?? null)
          setError(null)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Could not load live orders')
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    const scheduleSync = () => {
      if (syncTimeoutRef.current) clearTimeout(syncTimeoutRef.current)
      syncTimeoutRef.current = setTimeout(() => {
        syncTimeoutRef.current = null
        void loadOrders()
      }, 400)
    }

    const channel = supabase
      .channel('public-live-orders')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'orders' }, scheduleSync)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'orders' }, scheduleSync)
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'orders' }, scheduleSync)
      .subscribe()

    return () => {
      if (syncTimeoutRef.current) {
        clearTimeout(syncTimeoutRef.current)
        syncTimeoutRef.current = null
      }
      void supabase.removeChannel(channel)
    }
  }, [loadOrders])

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return orders
    return orders.filter(
      (order) =>
        order.customer_name.toLowerCase().includes(q) ||
        order.order_number.toLowerCase().includes(q)
    )
  }, [orders, search])

  const content = (
    <div className="stack-lg">
      <header className="row-between">
        <div className="stack-sm">
          <div className="row">
            <h1>Live Order Status</h1>
            <span className="badge badge-success">Live</span>
          </div>
          {weekLabel && <p className="muted">Week: {weekLabel}</p>}
        </div>
        {!embedded && (
          <Link to="/q/main" className="btn btn-sm">
            Menu
          </Link>
        )}
      </header>

      <div className="field">
        <label htmlFor="live-orders-search">Find your name</label>
        <input
          id="live-orders-search"
          className="input"
          type="search"
          placeholder="Search by customer name..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {error && <div className="alert alert-danger">{error}</div>}

      {loading ? (
        <p className="muted">Loading live orders...</p>
      ) : filteredOrders.length === 0 ? (
        <div className="card">
          <p className="muted">
            {orders.length === 0
              ? 'No active orders right now.'
              : 'No active orders match your search.'}
          </p>
        </div>
      ) : (
        <div className="stack-sm">
          {filteredOrders.map((order, idx) => (
            <article key={order.id} className="card stack-sm">
              <div className="row-between">
                <div className="row">
                  <span className="mono muted">#{idx + 1}</span>
                  <h3>{order.customer_name}</h3>
                </div>
                <span className="badge badge-warning">In Queue</span>
              </div>
              <div className="stack-sm" style={{ fontSize: '0.925rem' }}>
                {order.order_items.map((item) => (
                  <div key={item.id} className="row-between">
                    <span>
                      {item.quantity} × {item.item_name_snapshot}
                      {formatItemModifiers(item.milk_choice, item.ice_level)}
                    </span>
                    <span className="mono muted">{formatPrice(item.line_total_cents)}</span>
                  </div>
                ))}
              </div>
              <div className="row-between" style={{ paddingTop: 6, borderTop: '1px solid var(--border)' }}>
                <span className="muted" style={{ fontSize: '0.85rem' }}>
                  {formatDateTime(order.created_at)}
                </span>
                <strong className="mono">{formatPrice(order.subtotal_cents)}</strong>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  )

  return embedded ? content : <div className="page-container">{content}</div>
}
