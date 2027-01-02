import { useCallback, useEffect, useMemo, useState } from 'react'
import { adminFetch } from '../../lib/api'
import {
  formatDateTime,
  formatItemModifiers,
  formatPrice,
  getAvailableYears,
  getCurrentMontrealYearMonth,
  ICE_LEVELS,
  isIcedDrink,
  MONTH_OPTIONS,
} from '../../lib/format'
import { DrinkCustomizeModal, type CupModifiers } from '../../components/DrinkCustomizeModal'
import './ReportsPage.css'

interface SalesWeek {
  id: string
  week_label: string
  status: string
}

interface Expense {
  id: string
  sales_week_id: string
  name: string
  price_cents: number
  created_at: string
}

interface UnpaidOrderItem {
  id: string
  item_name_snapshot: string
  milk_choice?: string | null
  ice_level?: string | null
  unit_price_cents: number
  quantity: number
}

interface UnpaidOrder {
  id: string
  order_number: string
  customer_name: string
  status: string
  sales_week_status?: string
  subtotal_cents: number
  paid_cents: number
  created_at: string
  items: UnpaidOrderItem[]
}

interface ReportData {
  range_label: string
  total_sales_cents: number
  total_expenses_cents: number
  net_sales_cents: number
  paid_sales_cents: number
  unpaid_sales_cents: number
  order_count: number
  cancelled_count: number
  customer_count: number
  total_items_ordered: number
  top_items: Array<{ name: string; quantity: number; revenue_cents: number }>
  unpaid_orders: UnpaidOrder[]
}

interface ReportModifierDraft {
  orderId: string
  item: UnpaidOrderItem
  isIced: boolean
  applyToAll: boolean
  cups: CupModifiers[]
}

type ReportTab = 'expenses' | 'week' | 'month' | 'year'

export function ReportsPage() {
  const initialDate = useMemo(() => getCurrentMontrealYearMonth(), [])
  const availableYears = useMemo(() => getAvailableYears(), [])

  const [tab, setTab] = useState<ReportTab>('week')
  const [weeks, setWeeks] = useState<SalesWeek[]>([])
  const [selectedWeekId, setSelectedWeekId] = useState('')
  const [selectedMonthNum, setSelectedMonthNum] = useState(initialDate.month)
  const [selectedMonthYear, setSelectedMonthYear] = useState(String(initialDate.year))
  const [selectedYear, setSelectedYear] = useState(String(initialDate.year))
  const [milkChoicesEnabled, setMilkChoicesEnabled] = useState(true)

  // Sales report state
  const [report, setReport] = useState<ReportData | null>(null)
  const [loadedKey, setLoadedKey] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  // Unpaid order management state (mirrors OrdersPage)
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null)
  const [editingOrderId, setEditingOrderId] = useState<string | null>(null)
  const [editQuantities, setEditQuantities] = useState<Record<string, number>>({})
  const [modifierDraft, setModifierDraft] = useState<ReportModifierDraft | null>(null)
  const [partialOrderId, setPartialOrderId] = useState<string | null>(null)
  const [partialAmountInput, setPartialAmountInput] = useState('')

  // Expenses state
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [totalExpensesCents, setTotalExpensesCents] = useState(0)
  const [loadedExpensesWeekId, setLoadedExpensesWeekId] = useState<string | null>(null)
  const [newExpenseName, setNewExpenseName] = useState('')
  const [newExpensePrice, setNewExpensePrice] = useState('')
  const [savingExpense, setSavingExpense] = useState(false)
  const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null)
  const [editExpenseName, setEditExpenseName] = useState('')
  const [editExpensePrice, setEditExpensePrice] = useState('')

  useEffect(() => {
    let cancelled = false

    adminFetch('/api/admin/features')
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!cancelled && json && typeof json.milk_choices_enabled === 'boolean') {
          setMilkChoicesEnabled(json.milk_choices_enabled)
        }
      })
      .catch(() => {})

    adminFetch('/api/admin/sales-weeks')
      .then((res) => res.json())
      .then((json) => {
        if (cancelled) return
        const list = (json.sales_weeks ?? []) as SalesWeek[]
        setWeeks(list)
        if (list.length > 0) {
          setSelectedWeekId(list[0].id)
        } else {
          setLoadedKey('empty')
          setLoadedExpensesWeekId('empty')
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError('Could not load sales weeks')
          setLoadedKey('error')
          setLoadedExpensesWeekId('error')
        }
      })
    return () => {
      cancelled = true
    }
  }, [])

  const buildReportQuery = useCallback(() => {
    if (tab === 'week') return `type=week&id=${encodeURIComponent(selectedWeekId)}`
    if (tab === 'month') {
      return `type=month&month=${encodeURIComponent(`${selectedMonthYear}-${selectedMonthNum}`)}`
    }
    return `type=year&year=${encodeURIComponent(selectedYear)}`
  }, [tab, selectedMonthNum, selectedMonthYear, selectedWeekId, selectedYear])

  const reportQueryKey =
    tab === 'expenses' || (tab === 'week' && !selectedWeekId) ? null : buildReportQuery()
  const reportLoading = reportQueryKey !== null && loadedKey !== reportQueryKey
  const expensesLoading =
    tab === 'expenses' && Boolean(selectedWeekId) && loadedExpensesWeekId !== selectedWeekId

  const loadReport = useCallback(async () => {
    if (!reportQueryKey) return
    try {
      const res = await adminFetch(`/api/admin/reports?${reportQueryKey}`)
      const json = await res.json().catch(() => null)
      if (!res.ok) throw new Error(json?.error || 'Could not load report')
      setReport(json)
      setError(null)
      setLoadedKey(reportQueryKey)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load report')
      setLoadedKey(reportQueryKey)
    }
  }, [reportQueryKey])

  const loadExpenses = useCallback(async (weekId: string) => {
    if (!weekId) return
    try {
      const res = await adminFetch(`/api/admin/expenses?sales_week_id=${encodeURIComponent(weekId)}`)
      const json = await res.json().catch(() => null)
      if (!res.ok) throw new Error(json?.error || 'Could not load expenses')
      setExpenses(json.expenses ?? [])
      setTotalExpensesCents(json.total_expenses_cents ?? 0)
      setError(null)
      setLoadedExpensesWeekId(weekId)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load expenses')
      setLoadedExpensesWeekId(weekId)
    }
  }, [])

  useEffect(() => {
    if (!reportQueryKey) return
    let cancelled = false
    adminFetch(`/api/admin/reports?${reportQueryKey}`)
      .then(async (res) => {
        const json = await res.json().catch(() => null)
        if (!res.ok) throw new Error(json?.error || 'Could not load report')
        return json as ReportData
      })
      .then((json) => {
        if (!cancelled) {
          setReport(json)
          setError(null)
          setLoadedKey(reportQueryKey)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Could not load report')
          setLoadedKey(reportQueryKey)
        }
      })
    return () => {
      cancelled = true
    }
  }, [reportQueryKey])

  useEffect(() => {
    if (tab !== 'expenses' || !selectedWeekId) return
    let cancelled = false
    adminFetch(`/api/admin/expenses?sales_week_id=${encodeURIComponent(selectedWeekId)}`)
      .then(async (res) => {
        const json = await res.json().catch(() => null)
        if (!res.ok) throw new Error(json?.error || 'Could not load expenses')
        return json
      })
      .then((json) => {
        if (!cancelled) {
          setExpenses(json.expenses ?? [])
          setTotalExpensesCents(json.total_expenses_cents ?? 0)
          setError(null)
          setLoadedExpensesWeekId(selectedWeekId)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Could not load expenses')
          setLoadedExpensesWeekId(selectedWeekId)
        }
      })
    return () => {
      cancelled = true
    }
  }, [tab, selectedWeekId])

  async function handleExportCsv() {
    if (tab === 'expenses') return
    try {
      const res = await adminFetch(`/api/admin/reports?${buildReportQuery()}&format=csv`)
      if (!res.ok) throw new Error('CSV export failed')
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `mtlcoffee-${tab}-report.csv`
      anchor.click()
      URL.revokeObjectURL(url)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'CSV export failed')
    }
  }

  async function markOrderPaidFull(orderId: string) {
    setBusyOrderId(orderId)
    setError(null)
    try {
      const res = await adminFetch(`/api/admin/orders/${orderId}/payment-status`, {
        method: 'PATCH',
        body: JSON.stringify({ payment_status: 'paid' }),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok) throw new Error(json?.error || 'Could not record full payment')
      if (partialOrderId === orderId) {
        setPartialOrderId(null)
        setPartialAmountInput('')
      }
      if (editingOrderId === orderId) setEditingOrderId(null)
      await loadReport()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not record full payment')
    } finally {
      setBusyOrderId(null)
    }
  }

  async function recordPartialPayment(order: UnpaidOrder) {
    const remainingCents = Math.max(0, order.subtotal_cents - (order.paid_cents ?? 0))
    const parsed = Number.parseFloat(partialAmountInput)
    if (Number.isNaN(parsed) || parsed <= 0) {
      setError('Enter a valid partial payment amount greater than $0.00.')
      return
    }
    const amountCents = Math.round(parsed * 100)
    if (amountCents > remainingCents) {
      setError(`Amount exceeds remaining balance of ${formatPrice(remainingCents)}.`)
      return
    }

    setBusyOrderId(order.id)
    setError(null)
    try {
      const res = await adminFetch(`/api/admin/orders/${order.id}/payment-status`, {
        method: 'PATCH',
        body: JSON.stringify({ partial_amount_cents: amountCents }),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok) throw new Error(json?.error || 'Could not record partial payment')
      setPartialOrderId(null)
      setPartialAmountInput('')
      await loadReport()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not record partial payment')
    } finally {
      setBusyOrderId(null)
    }
  }

  async function cancelUnpaidOrder(order: UnpaidOrder) {
    const paidSoFar = order.paid_cents ?? 0
    const msg =
      paidSoFar > 0
        ? `Cancel order ${order.order_number}? ${formatPrice(paidSoFar)} was already paid and will be marked refunded (remember to refund customer).`
        : `Cancel order ${order.order_number}?`
    if (!window.confirm(msg)) return

    setBusyOrderId(order.id)
    setError(null)
    try {
      const res = await adminFetch(`/api/admin/orders/${order.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'cancelled' }),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok) throw new Error(json?.error || 'Could not cancel order')
      if (editingOrderId === order.id) setEditingOrderId(null)
      if (partialOrderId === order.id) {
        setPartialOrderId(null)
        setPartialAmountInput('')
      }
      await loadReport()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not cancel order')
    } finally {
      setBusyOrderId(null)
    }
  }

  function startEditingOrder(order: UnpaidOrder) {
    setPartialOrderId(null)
    const initial: Record<string, number> = {}
    for (const item of order.items) {
      initial[item.id] = item.quantity
    }
    setEditQuantities(initial)
    setEditingOrderId(order.id)
  }

  async function saveOrderItemEdits(order: UnpaidOrder) {
    const payload = order.items.map((item) => ({
      id: item.id,
      quantity: editQuantities[item.id] ?? item.quantity,
    }))
    if (!payload.some((p) => p.quantity > 0)) {
      setError('At least one item must remain on the order.')
      return
    }

    setBusyOrderId(order.id)
    setError(null)
    try {
      const res = await adminFetch(`/api/admin/orders/${order.id}/items`, {
        method: 'PATCH',
        body: JSON.stringify({ items: payload }),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok) throw new Error(json?.error || 'Could not save item changes')
      setEditingOrderId(null)
      await loadReport()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save item changes')
    } finally {
      setBusyOrderId(null)
    }
  }

  function openModifierEditor(order: UnpaidOrder, item: UnpaidOrderItem) {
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

  function updateModifierDraftCup(index: number, patch: Partial<CupModifiers>) {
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

  function toggleModifierDraftApplyAll(checked: boolean) {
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

  async function saveModifierDraft() {
    if (!modifierDraft) return
    const { orderId, item, cups } = modifierDraft

    setBusyOrderId(orderId)
    setError(null)
    try {
      const res = await adminFetch(`/api/admin/orders/${orderId}/items`, {
        method: 'PATCH',
        body: JSON.stringify({
          replace_item: { id: item.id, cups },
        }),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok) throw new Error(json?.error || 'Could not update item options')

      const updatedItems = (json.items ?? []) as UnpaidOrderItem[]
      if (editingOrderId === orderId) {
        const refreshedQty: Record<string, number> = {}
        for (const row of updatedItems) {
          refreshedQty[row.id] = row.quantity
        }
        setEditQuantities(refreshedQty)
      }
      setModifierDraft(null)
      await loadReport()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update item options')
    } finally {
      setBusyOrderId(null)
    }
  }

  async function handleAddExpense(event: React.FormEvent) {
    event.preventDefault()
    if (!selectedWeekId) return
    setError(null)

    const parsed = Number.parseFloat(newExpensePrice)
    if (!newExpenseName.trim()) {
      setError('Enter an expense description.')
      return
    }
    if (Number.isNaN(parsed) || parsed < 0) {
      setError('Enter a valid expense amount.')
      return
    }

    setSavingExpense(true)
    try {
      const res = await adminFetch('/api/admin/expenses', {
        method: 'POST',
        body: JSON.stringify({
          sales_week_id: selectedWeekId,
          name: newExpenseName.trim(),
          price_cents: Math.round(parsed * 100),
        }),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok) throw new Error(json?.error || 'Could not add expense')
      setNewExpenseName('')
      setNewExpensePrice('')
      await loadExpenses(selectedWeekId)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add expense')
    } finally {
      setSavingExpense(false)
    }
  }

  async function handleSaveExpenseEdit(expenseId: string) {
    const parsed = Number.parseFloat(editExpensePrice)
    if (!editExpenseName.trim() || Number.isNaN(parsed) || parsed < 0) {
      setError('Enter a valid name and price.')
      return
    }
    setSavingExpense(true)
    setError(null)
    try {
      const res = await adminFetch(`/api/admin/expenses/${expenseId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editExpenseName.trim(),
          price_cents: Math.round(parsed * 100),
        }),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok) throw new Error(json?.error || 'Could not update expense')
      setEditingExpenseId(null)
      await loadExpenses(selectedWeekId)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update expense')
    } finally {
      setSavingExpense(false)
    }
  }

  async function handleDeleteExpense(expense: Expense) {
    if (!window.confirm(`Delete expense "${expense.name}" (${formatPrice(expense.price_cents)})?`)) {
      return
    }
    setSavingExpense(true)
    setError(null)
    try {
      const res = await adminFetch(`/api/admin/expenses/${expense.id}`, {
        method: 'DELETE',
      })
      if (!res.ok) throw new Error('Could not delete expense')
      await loadExpenses(selectedWeekId)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete expense')
    } finally {
      setSavingExpense(false)
    }
  }

  return (
    <div className="stack-lg">
      <div className="row-between">
        <h1>Reports</h1>
        {tab !== 'expenses' && (
          <button
            type="button"
            className="btn btn-sm"
            disabled={!report}
            onClick={() => void handleExportCsv()}
          >
            Export CSV
          </button>
        )}
      </div>

      <div className="row-between">
        <div className="tabs" style={{ borderBottom: 'none', paddingBottom: 0 }}>
          {([
            { id: 'expenses', label: 'Expenses' },
            { id: 'week', label: 'Weekly' },
            { id: 'month', label: 'Monthly' },
            { id: 'year', label: 'Yearly' },
          ] as const).map((item) => (
            <button
              key={item.id}
              type="button"
              className={`tab-btn ${tab === item.id ? 'active' : ''}`}
              onClick={() => setTab(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="row">
          {(tab === 'week' || tab === 'expenses') && (
            <select
              className="select"
              style={{ width: 'auto', minWidth: 200 }}
              aria-label="Select sales week"
              value={selectedWeekId}
              onChange={(e) => setSelectedWeekId(e.target.value)}
            >
              {weeks.map((week) => (
                <option key={week.id} value={week.id}>
                  {week.week_label} ({week.status})
                </option>
              ))}
            </select>
          )}
          {tab === 'month' && (
            <>
              <select
                className="select"
                style={{ width: 'auto', minWidth: 140 }}
                aria-label="Select report month"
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
                aria-label="Select report year"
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
          )}
          {tab === 'year' && (
            <select
              className="select mono"
              style={{ width: 'auto', minWidth: 110 }}
              aria-label="Select report year"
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

      {tab === 'expenses' ? (
        <div className="stack-lg">
          <div className="card row-between">
            <span className="muted">Total Expenses (Selected Week)</span>
            <strong className="mono report-stat-value">{formatPrice(totalExpensesCents)}</strong>
          </div>

          <form className="card expense-form" onSubmit={handleAddExpense}>
            <div className="field" style={{ flex: 2, minWidth: 200 }}>
              <label htmlFor="expense-name">Expense Item</label>
              <input
                id="expense-name"
                className="input"
                type="text"
                placeholder="e.g. Oat Milk Case, Coffee Beans, Cups"
                maxLength={200}
                required
                value={newExpenseName}
                onChange={(e) => setNewExpenseName(e.target.value)}
              />
            </div>
            <div className="field" style={{ flex: 1, minWidth: 130 }}>
              <label htmlFor="expense-price">Price ($ CAD)</label>
              <input
                id="expense-price"
                className="input mono"
                type="number"
                step="0.01"
                min="0"
                placeholder="25.00"
                required
                value={newExpensePrice}
                onChange={(e) => setNewExpensePrice(e.target.value)}
              />
            </div>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={savingExpense || !selectedWeekId}
              style={{ alignSelf: 'flex-end' }}
            >
              {savingExpense ? 'Saving...' : 'Add Expense'}
            </button>
          </form>

          <section className="card stack">
            <h2>Weekly Expenses ({expenses.length})</h2>
            {expensesLoading ? (
              <p className="muted">Loading expenses...</p>
            ) : expenses.length === 0 ? (
              <p className="muted">No expenses logged for this week yet.</p>
            ) : (
              <div className="stack-sm">
                {expenses.map((expense) => {
                  const isEditing = editingExpenseId === expense.id
                  return (
                    <div key={expense.id} className="row-between unpaid-row">
                      {isEditing ? (
                        <div className="row" style={{ flex: 1 }}>
                          <input
                            className="input"
                            style={{ flex: 2, minWidth: 160 }}
                            aria-label="Edit expense name"
                            value={editExpenseName}
                            onChange={(e) => setEditExpenseName(e.target.value)}
                          />
                          <input
                            className="input mono"
                            style={{ width: 110 }}
                            type="number"
                            step="0.01"
                            min="0"
                            aria-label="Edit expense price"
                            value={editExpensePrice}
                            onChange={(e) => setEditExpensePrice(e.target.value)}
                          />
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            disabled={savingExpense}
                            onClick={() => void handleSaveExpenseEdit(expense.id)}
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => setEditingExpenseId(null)}
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <>
                          <div>
                            <strong>{expense.name}</strong>
                            <div className="muted" style={{ fontSize: '0.82rem' }}>
                              {formatDateTime(expense.created_at)}
                            </div>
                          </div>
                          <div className="row">
                            <strong className="mono">{formatPrice(expense.price_cents)}</strong>
                            <button
                              type="button"
                              className="btn btn-sm"
                              disabled={savingExpense}
                              onClick={() => {
                                setEditingExpenseId(expense.id)
                                setEditExpenseName(expense.name)
                                setEditExpensePrice((expense.price_cents / 100).toFixed(2))
                              }}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm btn-danger"
                              disabled={savingExpense}
                              onClick={() => void handleDeleteExpense(expense)}
                            >
                              Delete
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </section>
        </div>
      ) : reportLoading ? (
        <p className="muted">Loading report...</p>
      ) : report ? (
        <>
          <div className="report-stats-grid">
            <div className="card stack-sm">
              <span className="muted" style={{ fontSize: '0.85rem' }}>Total Sales (Paid)</span>
              <strong className="mono report-stat-value">{formatPrice(report.total_sales_cents)}</strong>
              <span className="muted" style={{ fontSize: '0.8rem' }}>
                Unpaid {formatPrice(report.unpaid_sales_cents)} pending
              </span>
            </div>
            <div className="card stack-sm">
              <span className="muted" style={{ fontSize: '0.85rem' }}>Total Expenses</span>
              <strong className="mono report-stat-value">{formatPrice(report.total_expenses_cents)}</strong>
            </div>
            <div className="card stack-sm">
              <span className="muted" style={{ fontSize: '0.85rem' }}>Net Sales</span>
              <strong className="mono report-stat-value">{formatPrice(report.net_sales_cents)}</strong>
              <span className="muted" style={{ fontSize: '0.8rem' }}>Paid sales − Expenses</span>
            </div>
            <div className="card stack-sm">
              <span className="muted" style={{ fontSize: '0.85rem' }}>Orders</span>
              <strong className="mono report-stat-value">{report.order_count}</strong>
              <span className="muted" style={{ fontSize: '0.8rem' }}>
                {report.cancelled_count} cancelled · {report.customer_count} customers · {report.total_items_ordered} items
              </span>
            </div>
          </div>

          <section className="card stack">
            <div className="row-between">
              <h2>Top Items</h2>
              <span className="muted" style={{ fontSize: '0.82rem' }}>Paid orders only</span>
            </div>
            {report.top_items.length === 0 ? (
              <p className="muted">No paid items in this range yet.</p>
            ) : (
              <table className="report-table">
                <thead>
                  <tr>
                    <th>Item</th>
                    <th className="num">Qty</th>
                    <th className="num">Revenue</th>
                  </tr>
                </thead>
                <tbody>
                  {report.top_items.map((item) => (
                    <tr key={item.name}>
                      <td>{item.name}</td>
                      <td className="num mono">{item.quantity}</td>
                      <td className="num mono">{formatPrice(item.revenue_cents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <section className="card stack">
            <h2>Unpaid Orders ({report.unpaid_orders.length})</h2>
            {report.unpaid_orders.length === 0 ? (
              <p className="muted">All orders in this range are paid.</p>
            ) : (
              <div className="stack-sm">
                {report.unpaid_orders.map((order) => {
                  const isEditing = editingOrderId === order.id
                  const isEnteringPartial = partialOrderId === order.id
                  const isClosed = order.sales_week_status === 'closed'
                  const canModify =
                    !isClosed && order.status !== 'complete' && order.status !== 'cancelled'
                  const paidCents = order.paid_cents ?? 0
                  const remainingCents = Math.max(0, order.subtotal_cents - paidCents)
                  const isBusy = busyOrderId === order.id

                  return (
                    <div key={order.id} className="unpaid-order-block stack-sm">
                      <div className="row-between">
                        <div className="stack-sm" style={{ gap: 4 }}>
                          <div className="row">
                            <strong>{order.customer_name}</strong>
                            <span className="mono muted" style={{ fontSize: '0.85rem' }}>
                              {order.order_number}
                            </span>
                            {paidCents > 0 && <span className="badge badge-warning">partial</span>}
                          </div>
                          <div className="muted" style={{ fontSize: '0.82rem' }}>
                            {formatDateTime(order.created_at)}
                            {paidCents > 0 &&
                              ` · Paid ${formatPrice(paidCents)} · Bal ${formatPrice(remainingCents)}`}
                          </div>
                        </div>

                        <strong className="mono" style={{ fontSize: '1.02rem' }}>
                          {formatPrice(order.subtotal_cents)}
                        </strong>
                      </div>

                      <div className="stack-sm">
                        {order.items.map((item) => {
                          const qty = isEditing
                            ? (editQuantities[item.id] ?? item.quantity)
                            : item.quantity
                          return (
                            <div
                              key={item.id}
                              className="row-between"
                              style={{ fontSize: '0.9rem' }}
                            >
                              <span
                                style={
                                  qty === 0
                                    ? { textDecoration: 'line-through', opacity: 0.5 }
                                    : undefined
                                }
                              >
                                {qty} × {item.item_name_snapshot}
                                {formatItemModifiers(item.milk_choice, item.ice_level)}
                              </span>
                              {isEditing && (
                                <div className="row" style={{ gap: 6 }}>
                                  {(milkChoicesEnabled ||
                                    isIcedDrink(item.item_name_snapshot)) &&
                                    qty > 0 && (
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

                      <div className="unpaid-order-actions">
                        {isEditing ? (
                          <>
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              disabled={isBusy}
                              onClick={() => void saveOrderItemEdits(order)}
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
                          <div className="row" style={{ gap: 6 }}>
                            <span className="muted" style={{ fontSize: '0.82rem' }}>
                              Due {formatPrice(remainingCents)}:
                            </span>
                            <input
                              type="number"
                              step="0.01"
                              min="0.01"
                              max={(remainingCents / 100).toFixed(2)}
                              className="input mono report-partial-input"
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
                        ) : (
                          <>
                            {canModify && (
                              <button
                                type="button"
                                className="btn btn-sm"
                                disabled={isBusy}
                                onClick={() => startEditingOrder(order)}
                              >
                                Edit Items
                              </button>
                            )}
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
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              disabled={isBusy}
                              onClick={() => void markOrderPaidFull(order.id)}
                            >
                              Paid Full
                            </button>
                            {canModify && (
                              <button
                                type="button"
                                className="btn btn-sm btn-danger"
                                disabled={isBusy}
                                onClick={() => void cancelUnpaidOrder(order)}
                              >
                                Cancel
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </section>
        </>
      ) : null}

      {modifierDraft && (
        <DrinkCustomizeModal
          itemName={modifierDraft.item.item_name_snapshot}
          unitPriceCents={modifierDraft.item.unit_price_cents}
          isIced={modifierDraft.isIced}
          milkChoicesEnabled={milkChoicesEnabled}
          cups={modifierDraft.cups}
          applyToAll={modifierDraft.applyToAll}
          confirmLabel="Save Options"
          saving={busyOrderId === modifierDraft.orderId}
          onToggleApplyToAll={toggleModifierDraftApplyAll}
          onUpdateCup={updateModifierDraftCup}
          onCancel={() => setModifierDraft(null)}
          onConfirm={() => void saveModifierDraft()}
        />
      )}
    </div>
  )
}
