import { useEffect, useMemo, useState } from 'react'
import { adminFetch } from '../../lib/api'
import {
  formatPrice,
  getAvailableYears,
  getCurrentMontrealYearMonth,
  MONTH_OPTIONS,
} from '../../lib/format'
import './KpiPage.css'

interface KpiResponse {
  month: string
  current: {
    total_sales_cents: number
    paid_sales_cents: number
    unpaid_sales_cents: number
    order_count: number
    unpaid_order_count: number
    cancelled_count: number
    avg_order_cents: number
    total_items: number
    categories: Array<{ category: string; quantity: number; revenue_cents: number }>
    top_items: Array<{ name: string; category: string; quantity: number; revenue_cents: number }>
  }
  previous: {
    total_sales_cents: number
    order_count: number
    avg_order_cents: number
    total_items: number
  }
}

function formatDelta(current: number, previous: number): string {
  if (previous === 0) {
    return current > 0 ? 'New this month' : 'No prior data'
  }
  const pct = Math.round(((current - previous) / previous) * 100)
  return `${pct >= 0 ? '+' : ''}${pct}% vs last month`
}

export function KpiPage() {
  const initialDate = useMemo(() => getCurrentMontrealYearMonth(), [])
  const availableYears = useMemo(() => getAvailableYears(), [])

  const [selectedMonthNum, setSelectedMonthNum] = useState(initialDate.month)
  const [selectedYear, setSelectedYear] = useState(String(initialDate.year))
  const month = `${selectedYear}-${selectedMonthNum}`

  const [data, setData] = useState<KpiResponse | null>(null)
  const [loadedMonth, setLoadedMonth] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const loading = loadedMonth !== month

  useEffect(() => {
    let cancelled = false
    adminFetch(`/api/admin/kpi?month=${encodeURIComponent(month)}`)
      .then(async (res) => {
        const json = await res.json().catch(() => null)
        if (!res.ok) throw new Error(json?.error || 'Failed to load KPI metrics')
        return json as KpiResponse
      })
      .then((json) => {
        if (!cancelled) {
          setData(json)
          setError(null)
          setLoadedMonth(month)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setData(null)
          setError(err instanceof Error ? err.message : 'Failed to load KPI metrics')
          setLoadedMonth(month)
        }
      })

    return () => {
      cancelled = true
    }
  }, [month])

  return (
    <div className="stack-lg">
      <div className="row-between">
        <div className="stack-sm">
          <h1>KPI Overview</h1>
          <p className="muted">Monthly performance &amp; category breakdown</p>
        </div>
        <div className="row">
          <select
            className="select"
            style={{ width: 'auto', minWidth: 140 }}
            aria-label="Select KPI month"
            value={selectedMonthNum}
            onChange={(e) => setSelectedMonthNum(e.target.value)}
          >
            {MONTH_OPTIONS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
          <select
            className="select mono"
            style={{ width: 'auto', minWidth: 100 }}
            aria-label="Select KPI year"
            value={selectedYear}
            onChange={(e) => setSelectedYear(e.target.value)}
          >
            {availableYears.map((y) => (
              <option key={y} value={String(y)}>
                {y}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error && <div className="alert alert-danger">{error}</div>}

      {loading ? (
        <p className="muted">Loading KPI metrics...</p>
      ) : data ? (
        <>
          <div className="kpi-grid">
            <div className="card stack-sm">
              <span className="muted kpi-label">Total Sales (Paid)</span>
              <strong className="mono kpi-value">{formatPrice(data.current.total_sales_cents)}</strong>
              <span className="muted kpi-delta">
                {formatDelta(data.current.total_sales_cents, data.previous.total_sales_cents)}
              </span>
              {data.current.unpaid_sales_cents > 0 && (
                <span className="muted kpi-delta">
                  Unpaid {formatPrice(data.current.unpaid_sales_cents)} pending
                </span>
              )}
            </div>

            <div className="card stack-sm">
              <span className="muted kpi-label">Paid Orders</span>
              <strong className="mono kpi-value">{data.current.order_count}</strong>
              <span className="muted kpi-delta">
                {formatDelta(data.current.order_count, data.previous.order_count)}
              </span>
              {data.current.unpaid_order_count > 0 && (
                <span className="muted kpi-delta">
                  {data.current.unpaid_order_count} unpaid pending
                </span>
              )}
            </div>

            <div className="card stack-sm">
              <span className="muted kpi-label">Avg Paid Order</span>
              <strong className="mono kpi-value">{formatPrice(data.current.avg_order_cents)}</strong>
              <span className="muted kpi-delta">
                {formatDelta(data.current.avg_order_cents, data.previous.avg_order_cents)}
              </span>
            </div>

            <div className="card stack-sm">
              <span className="muted kpi-label">Paid Items Sold</span>
              <strong className="mono kpi-value">{data.current.total_items}</strong>
              <span className="muted kpi-delta">
                {formatDelta(data.current.total_items, data.previous.total_items)}
              </span>
            </div>
          </div>

          <section className="card stack">
            <div className="row-between">
              <h2>Sales by Category</h2>
              <span className="muted" style={{ fontSize: '0.82rem' }}>Paid orders only</span>
            </div>
            {data.current.categories.length === 0 ? (
              <p className="muted">No paid orders recorded for {data.month}.</p>
            ) : (
              <table className="kpi-table">
                <thead>
                  <tr>
                    <th>Category</th>
                    <th className="num">Qty Sold</th>
                    <th className="num">Revenue</th>
                  </tr>
                </thead>
                <tbody>
                  {data.current.categories.map((cat) => (
                    <tr key={cat.category}>
                      <td>{cat.category}</td>
                      <td className="num mono">{cat.quantity}</td>
                      <td className="num mono">{formatPrice(cat.revenue_cents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <section className="card stack">
            <div className="row-between">
              <h2>Top Items ({data.month})</h2>
              <span className="muted" style={{ fontSize: '0.82rem' }}>Paid orders only</span>
            </div>
            {data.current.top_items.length === 0 ? (
              <p className="muted">No paid items sold yet this month.</p>
            ) : (
              <table className="kpi-table">
                <thead>
                  <tr>
                    <th>Item</th>
                    <th>Category</th>
                    <th className="num">Qty</th>
                    <th className="num">Revenue</th>
                  </tr>
                </thead>
                <tbody>
                  {data.current.top_items.map((item) => (
                    <tr key={item.name}>
                      <td>{item.name}</td>
                      <td><span className="badge">{item.category}</span></td>
                      <td className="num mono">{item.quantity}</td>
                      <td className="num mono">{formatPrice(item.revenue_cents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </>
      ) : null}
    </div>
  )
}
