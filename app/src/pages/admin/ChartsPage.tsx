import { useEffect, useMemo, useState } from 'react'
import { adminFetch } from '../../lib/api'
import {
  formatPrice,
  getAvailableYears,
  getCurrentMontrealYearMonth,
  MONTH_OPTIONS,
} from '../../lib/format'
import './ChartsPage.css'

interface TimelineBucket {
  key: string
  label: string
  orders: number
  sales_cents: number
}

interface CategoryDatum {
  category: string
  quantity: number
  revenue_cents: number
  share_pct: number
}

interface PeakHourDatum {
  hour: number
  label: string
  orders: number
}

interface DrinkDatum {
  name: string
  quantity: number
  revenue_cents: number
}

interface MilkDatum {
  label: string
  quantity: number
  share_pct: number
}

interface SalesWeek {
  id: string
  week_label: string
  status: string
}

interface ChartsResponse {
  range_type: 'week' | 'month' | 'year'
  range_label: string
  total_orders: number
  total_sales_cents: number
  unpaid_sales_cents: number
  total_items: number
  total_paid_items: number
  timeline: TimelineBucket[]
  categories: CategoryDatum[]
  peak_hours: PeakHourDatum[]
  top_drinks: DrinkDatum[]
  milk_mix: MilkDatum[]
}

const TIER_OPACITIES = [1, 0.72, 0.48, 0.28]

export function ChartsPage() {
  const initialDate = useMemo(() => getCurrentMontrealYearMonth(), [])
  const availableYears = useMemo(() => getAvailableYears(), [])

  const [rangeType, setRangeType] = useState<'week' | 'month' | 'year'>('week')
  const [weeks, setWeeks] = useState<SalesWeek[]>([])
  const [selectedWeekId, setSelectedWeekId] = useState('')
  const [selectedMonthNum, setSelectedMonthNum] = useState(initialDate.month)
  const [selectedMonthYear, setSelectedMonthYear] = useState(String(initialDate.year))
  const [selectedYear, setSelectedYear] = useState(String(initialDate.year))
  const [timelineMetric, setTimelineMetric] = useState<'orders' | 'sales'>('orders')
  const [hoveredTimeline, setHoveredTimeline] = useState<TimelineBucket | null>(null)
  const [hoveredHour, setHoveredHour] = useState<PeakHourDatum | null>(null)

  const [data, setData] = useState<ChartsResponse | null>(null)
  const [loadedQuery, setLoadedQuery] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    adminFetch('/api/admin/sales-weeks')
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (cancelled) return
        const list = (json?.sales_weeks ?? []) as SalesWeek[]
        setWeeks(list)
        if (list.length > 0) {
          setSelectedWeekId(list[0].id)
        } else {
          setLoadedQuery('empty')
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError('Could not load sales weeks')
          setLoadedQuery('error')
        }
      })
    return () => {
      cancelled = true
    }
  }, [])

  const queryString =
    rangeType === 'week'
      ? selectedWeekId
        ? `type=week&id=${encodeURIComponent(selectedWeekId)}`
        : null
      : rangeType === 'year'
        ? `type=year&year=${encodeURIComponent(selectedYear)}`
        : `type=month&month=${encodeURIComponent(`${selectedMonthYear}-${selectedMonthNum}`)}`

  const loading = queryString !== null ? loadedQuery !== queryString : loadedQuery === null

  useEffect(() => {
    if (!queryString) return
    let cancelled = false
    adminFetch(`/api/admin/charts?${queryString}`)
      .then(async (res) => {
        const json = await res.json().catch(() => null)
        if (!res.ok) throw new Error(json?.error || 'Failed to load charts')
        return json as ChartsResponse
      })
      .then((json) => {
        if (!cancelled) {
          setData(json)
          setError(null)
          setLoadedQuery(queryString)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setData(null)
          setError(err instanceof Error ? err.message : 'Failed to load charts')
          setLoadedQuery(queryString)
        }
      })

    return () => {
      cancelled = true
    }
  }, [queryString])

  const maxTimelineVal = useMemo(() => {
    if (!data) return 1
    const values = data.timeline.map((b) =>
      timelineMetric === 'orders' ? b.orders : b.sales_cents
    )
    return Math.max(1, ...values)
  }, [data, timelineMetric])

  const maxHourVal = useMemo(() => {
    if (!data) return 1
    return Math.max(1, ...data.peak_hours.map((h) => h.orders))
  }, [data])

  const busiestHour = useMemo(() => {
    if (!data || data.total_orders === 0) return null
    return data.peak_hours.reduce<PeakHourDatum | null>(
      (best, cur) => (!best || cur.orders > best.orders ? cur : best),
      null
    )
  }, [data])

  const maxDrinkQty = useMemo(() => {
    if (!data || data.top_drinks.length === 0) return 1
    return Math.max(1, ...data.top_drinks.map((d) => d.quantity))
  }, [data])

  return (
    <div className="stack-lg">
      <div className="row-between">
        <div className="stack-sm">
          <h1>Charts</h1>
          <p className="muted">Visual trends for orders, categories, and peak hours</p>
        </div>

        <div className="row">
          <div className="tabs" style={{ borderBottom: 'none', paddingBottom: 0 }}>
            <button
              type="button"
              className={`tab-btn ${rangeType === 'week' ? 'active' : ''}`}
              onClick={() => setRangeType('week')}
            >
              Weekly
            </button>
            <button
              type="button"
              className={`tab-btn ${rangeType === 'month' ? 'active' : ''}`}
              onClick={() => setRangeType('month')}
            >
              Monthly
            </button>
            <button
              type="button"
              className={`tab-btn ${rangeType === 'year' ? 'active' : ''}`}
              onClick={() => setRangeType('year')}
            >
              Yearly
            </button>
          </div>

          {rangeType === 'week' ? (
            <select
              className="select"
              style={{ width: 'auto', minWidth: 200 }}
              aria-label="Select charts sales week"
              value={selectedWeekId}
              onChange={(e) => setSelectedWeekId(e.target.value)}
            >
              {weeks.map((week) => (
                <option key={week.id} value={week.id}>
                  {week.week_label} ({week.status})
                </option>
              ))}
            </select>
          ) : rangeType === 'month' ? (
            <>
              <select
                className="select"
                style={{ width: 'auto', minWidth: 135 }}
                aria-label="Select charts month"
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
                style={{ width: 'auto', minWidth: 96 }}
                aria-label="Select charts year"
                value={selectedMonthYear}
                onChange={(e) => setSelectedMonthYear(e.target.value)}
              >
                {availableYears.map((y) => (
                  <option key={y} value={String(y)}>
                    {y}
                  </option>
                ))}
              </select>
            </>
          ) : (
            <select
              className="select mono"
              style={{ width: 'auto', minWidth: 105 }}
              aria-label="Select charts year"
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
            >
              {availableYears.map((y) => (
                <option key={y} value={String(y)}>
                  {y}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {error && <div className="alert alert-danger">{error}</div>}

      {loading ? (
        <p className="muted">Loading charts...</p>
      ) : data ? (
        <div className="stack-lg">
          {/* 1. Orders / Sales Over Time */}
          <section className="card stack">
            <div className="row-between">
              <div>
                <h2>
                  {timelineMetric === 'orders' ? 'Orders Over Time' : 'Paid Sales Over Time'}
                </h2>
                <p className="muted chart-sub">
                  {hoveredTimeline
                    ? `${rangeType === 'month' ? `Day ${hoveredTimeline.label}` : hoveredTimeline.label}: ${hoveredTimeline.orders} orders · ${formatPrice(hoveredTimeline.sales_cents)} paid`
                    : `${data.total_orders} orders · ${formatPrice(data.total_sales_cents)} paid${data.unpaid_sales_cents > 0 ? ` · ${formatPrice(data.unpaid_sales_cents)} unpaid pending` : ''} (${data.range_label})`}
                </p>
              </div>
              <div className="row" style={{ gap: 6 }}>
                <button
                  type="button"
                  className={`tab-btn ${timelineMetric === 'orders' ? 'active' : ''}`}
                  onClick={() => setTimelineMetric('orders')}
                >
                  Orders
                </button>
                <button
                  type="button"
                  className={`tab-btn ${timelineMetric === 'sales' ? 'active' : ''}`}
                  onClick={() => setTimelineMetric('sales')}
                >
                  Sales ($)
                </button>
              </div>
            </div>

            {data.total_orders === 0 ? (
              <p className="muted">No orders recorded in this period yet.</p>
            ) : (
              <div className="svg-chart-wrap">
                <svg
                  className="svg-chart"
                  viewBox="0 0 720 210"
                  role="img"
                  aria-label={`${timelineMetric === 'orders' ? 'Orders' : 'Sales'} over time`}
                  onMouseLeave={() => setHoveredTimeline(null)}
                >
                  {/* Baseline & mid guide */}
                  <line x1="20" y1="30" x2="700" y2="30" className="chart-grid-line" />
                  <line x1="20" y1="100" x2="700" y2="100" className="chart-grid-line" />
                  <line x1="20" y1="170" x2="700" y2="170" className="chart-axis-line" />

                  {data.timeline.map((bucket, idx) => {
                    const count = data.timeline.length
                    const plotWidth = 680
                    const slotWidth = plotWidth / count
                    const barWidth = Math.max(6, Math.min(34, slotWidth * 0.68))
                    const val =
                      timelineMetric === 'orders' ? bucket.orders : bucket.sales_cents
                    const height = val > 0 ? Math.max(4, (val / maxTimelineVal) * 140) : 0
                    const x = 20 + idx * slotWidth + (slotWidth - barWidth) / 2
                    const y = 170 - height
                    const showLabel =
                      count <= 12 || idx === 0 || idx === count - 1 || (idx + 1) % 5 === 0
                    const isHovered = hoveredTimeline?.key === bucket.key

                    return (
                      <g
                        key={bucket.key}
                        className="chart-bar-group"
                        onMouseEnter={() => setHoveredTimeline(bucket)}
                      >
                        <rect
                          x={20 + idx * slotWidth}
                          y={20}
                          width={slotWidth}
                          height={160}
                          fill="transparent"
                        />
                        <rect
                          x={x}
                          y={y}
                          width={barWidth}
                          height={height}
                          rx="3"
                          className={`chart-bar ${isHovered ? 'is-hovered' : ''}`}
                        />
                        {showLabel && (
                          <text
                            x={20 + idx * slotWidth + slotWidth / 2}
                            y="194"
                            textAnchor="middle"
                            className="chart-axis-label"
                          >
                            {bucket.label}
                          </text>
                        )}
                      </g>
                    )
                  })}
                </svg>
              </div>
            )}
          </section>

          {/* 2. Category Breakdown & Peak Hours */}
          <div className="charts-two-col">
            <section className="card stack">
              <div>
                <h2>Category Share</h2>
                <p className="muted chart-sub">
                  Paid orders only — COFFEE, MATCHALOVERS, CHOCO-BLISS &amp; OTHERS
                </p>
              </div>

              {data.total_paid_items === 0 ? (
                <p className="muted">No paid items sold yet in this period.</p>
              ) : (
                <>
                  {/* Stacked share bar */}
                  <div className="stacked-bar" aria-label="Category share breakdown">
                    {data.categories
                      .filter((c) => c.quantity > 0)
                      .map((cat, idx) => (
                        <div
                          key={cat.category}
                          className="stacked-bar-segment"
                          style={{
                            width: `${Math.max(4, cat.share_pct)}%`,
                            opacity: TIER_OPACITIES[idx % TIER_OPACITIES.length],
                          }}
                          title={`${cat.category}: ${cat.share_pct}% (${cat.quantity} items)`}
                        />
                      ))}
                  </div>

                  <div className="stack-sm">
                    {data.categories.map((cat, idx) => (
                      <div key={cat.category} className="hbar-row stack-sm" style={{ gap: 4 }}>
                        <div className="row-between" style={{ fontSize: '0.88rem' }}>
                          <span className="hbar-label">
                            <span
                              className="legend-dot"
                              style={{ opacity: TIER_OPACITIES[idx % TIER_OPACITIES.length] }}
                            />
                            {cat.category}
                          </span>
                          <span className="mono muted">
                            {cat.quantity} ({cat.share_pct}%) · {formatPrice(cat.revenue_cents)}
                          </span>
                        </div>
                        <div className="hbar-track">
                          <div
                            className="hbar-fill"
                            style={{
                              width: `${cat.share_pct}%`,
                              opacity: TIER_OPACITIES[idx % TIER_OPACITIES.length],
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </section>

            <section className="card stack">
              <div>
                <h2>Peak Ordering Hours</h2>
                <p className="muted chart-sub">
                  {hoveredHour
                    ? `${hoveredHour.label}: ${hoveredHour.orders} ${hoveredHour.orders === 1 ? 'order' : 'orders'}`
                    : busiestHour
                      ? `Busiest hour: ${busiestHour.label} (${busiestHour.orders} ${busiestHour.orders === 1 ? 'order' : 'orders'})`
                      : 'Orders by Montreal local hour'}
                </p>
              </div>

              {data.total_orders === 0 ? (
                <p className="muted">No orders recorded yet.</p>
              ) : (
                <div className="svg-chart-wrap">
                  <svg
                    className="svg-chart"
                    viewBox="0 0 460 200"
                    role="img"
                    aria-label="Peak ordering hours"
                    onMouseLeave={() => setHoveredHour(null)}
                  >
                    <line x1="12" y1="30" x2="448" y2="30" className="chart-grid-line" />
                    <line x1="12" y1="95" x2="448" y2="95" className="chart-grid-line" />
                    <line x1="12" y1="160" x2="448" y2="160" className="chart-axis-line" />

                    {data.peak_hours.map((slot, idx) => {
                      const count = data.peak_hours.length
                      const plotWidth = 436
                      const slotWidth = plotWidth / count
                      const barWidth = Math.max(8, Math.min(28, slotWidth * 0.65))
                      const height =
                        slot.orders > 0 ? Math.max(4, (slot.orders / maxHourVal) * 130) : 0
                      const x = 12 + idx * slotWidth + (slotWidth - barWidth) / 2
                      const y = 160 - height
                      const showLabel = count <= 10 || idx % 2 === 0
                      const isPeak = busiestHour?.hour === slot.hour && slot.orders > 0
                      const isHovered = hoveredHour?.hour === slot.hour

                      return (
                        <g
                          key={slot.hour}
                          className="chart-bar-group"
                          onMouseEnter={() => setHoveredHour(slot)}
                        >
                          <rect
                            x={12 + idx * slotWidth}
                            y={20}
                            width={slotWidth}
                            height={150}
                            fill="transparent"
                          />
                          <rect
                            x={x}
                            y={y}
                            width={barWidth}
                            height={height}
                            rx="3"
                            className={`chart-bar ${isPeak ? 'is-peak' : ''} ${isHovered ? 'is-hovered' : ''}`}
                          />
                          {showLabel && (
                            <text
                              x={12 + idx * slotWidth + slotWidth / 2}
                              y="184"
                              textAnchor="middle"
                              className="chart-axis-label"
                            >
                              {slot.label.replace(' ', '')}
                            </text>
                          )}
                        </g>
                      )
                    })}
                  </svg>
                </div>
              )}
            </section>
          </div>

          {/* 3. Top Drinks & Milk Choice Mix */}
          <div className="charts-two-col">
            <section className="card stack">
              <div>
                <h2>Top Drinks</h2>
                <p className="muted chart-sub">Paid orders only</p>
              </div>

              {data.top_drinks.length === 0 ? (
                <p className="muted">No paid drinks sold yet.</p>
              ) : (
                <div className="stack-sm">
                  {data.top_drinks.map((drink, idx) => (
                    <div key={drink.name} className="hbar-row stack-sm" style={{ gap: 4 }}>
                      <div className="row-between" style={{ fontSize: '0.88rem' }}>
                        <span className="hbar-label">{drink.name}</span>
                        <span className="mono muted">
                          {drink.quantity} · {formatPrice(drink.revenue_cents)}
                        </span>
                      </div>
                      <div className="hbar-track">
                        <div
                          className="hbar-fill"
                          style={{
                            width: `${Math.round((drink.quantity / maxDrinkQty) * 100)}%`,
                            opacity: idx === 0 ? 1 : Math.max(0.38, 0.88 - idx * 0.1),
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="card stack">
              <div>
                <h2>Milk Choice Mix</h2>
                <p className="muted chart-sub">Helpful for milk inventory planning</p>
              </div>

              {data.total_items === 0 ? (
                <p className="muted">No drink modifiers recorded yet.</p>
              ) : (
                <div className="stack-sm">
                  {data.milk_mix.map((milk, idx) => (
                    <div key={milk.label} className="hbar-row stack-sm" style={{ gap: 4 }}>
                      <div className="row-between" style={{ fontSize: '0.88rem' }}>
                        <span className="hbar-label">{milk.label}</span>
                        <span className="mono muted">
                          {milk.quantity} ({milk.share_pct}%)
                        </span>
                      </div>
                      <div className="hbar-track">
                        <div
                          className="hbar-fill"
                          style={{
                            width: `${milk.share_pct}%`,
                            opacity: TIER_OPACITIES[idx % TIER_OPACITIES.length],
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      ) : null}
    </div>
  )
}
