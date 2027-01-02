import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ArchedTitle,
  BrewingTrioSketch,
  CoffeeBeanFriendSketch,
  TakeawayCupSketch,
  WavyDivider,
} from '../components/MenuArtwork'
import {
  DrinkCustomizeModal,
  type CupModifiers,
} from '../components/DrinkCustomizeModal'
import {
  allowsNoMilk,
  defaultMilkForDrink,
  formatPrice,
  ICE_LEVELS,
  isIcedDrink,
  MILK_CHOICES,
  normalizeMenuCategory,
  sortMenuCategories,
} from '../lib/format'
import './MenuPage.css'

interface MenuItem {
  id: string
  category: string
  name: string
  description: string | null
  price_cents: number
  display_order: number
  image_url: string | null
}

interface MenuResponse {
  qr_target: { code: string; label: string }
  sales_week: { id: string; week_label: string } | null
  menu_items: MenuItem[]
  store_closed: boolean
  live_order_status_enabled?: boolean
  weekly_code_lookup_enabled?: boolean
  milk_choices_enabled?: boolean
}

interface CartEntry {
  key: string
  menu_item_id: string
  milk_choice: string | null
  ice_level: string | null
  quantity: number
}

interface CustomizationDraft {
  item: MenuItem
  isIced: boolean
  applyToAll: boolean
  cups: CupModifiers[]
  editingCartKey?: string
}

interface MenuPageProps {
  codeOverride?: string
}

function buildCartKey(
  menuItemId: string,
  milkChoice: string | null,
  iceLevel: string | null
): string {
  return `${menuItemId}::${milkChoice ?? ''}::${iceLevel ?? ''}`
}

function formatCartModifiers(
  item: MenuItem,
  milkChoice: string | null,
  iceLevel: string | null,
  milkChoicesEnabled: boolean
): string[] {
  const parts: string[] = []
  if (milkChoicesEnabled) {
    if (milkChoice) parts.push(milkChoice)
    else if (allowsNoMilk(item.name)) parts.push('No Milk')
  }
  if (iceLevel) {
    parts.push(iceLevel)
  }
  return parts
}

function formatCartItemLabel(
  item: MenuItem,
  milkChoice: string | null,
  iceLevel: string | null,
  milkChoicesEnabled: boolean
): string {
  const parts = formatCartModifiers(item, milkChoice, iceLevel, milkChoicesEnabled)
  return parts.length > 0 ? `${item.name} (${parts.join(', ')})` : item.name
}

export function MenuPage({ codeOverride }: MenuPageProps = {}) {
  const { code: routeCode = 'main' } = useParams<{ code: string }>()
  const code = codeOverride ?? routeCode
  const navigate = useNavigate()

  const [menuData, setMenuData] = useState<MenuResponse | null>(null)
  const [loadedCode, setLoadedCode] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const loading = loadedCode !== code

  const [pendingQtyByItem, setPendingQtyByItem] = useState<Record<string, number>>({})
  const [customizing, setCustomizing] = useState<CustomizationDraft | null>(null)

  const [cart, setCart] = useState<CartEntry[]>([])
  const [customerName, setCustomerName] = useState('')
  const [customerNote, setCustomerNote] = useState('')
  const [showReview, setShowReview] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)

  const cartSectionRef = useRef<HTMLElement | null>(null)
  const [cartInView, setCartInView] = useState(false)
  const idempotencyKeyRef = useRef<string | null>(null)

  useEffect(() => {
    idempotencyKeyRef.current = null
  }, [cart, customerName, customerNote, code])

  useEffect(() => {
    let cancelled = false

    fetch(`/api/public/menu/${encodeURIComponent(code)}`)
      .then(async (res) => {
        const json = await res.json().catch(() => null)
        if (!res.ok) {
          throw new Error(json?.error || 'Could not load menu.')
        }
        return json as MenuResponse
      })
      .then((data) => {
        if (!cancelled) {
          setMenuData(data)
          setError(null)
          setLoadedCode(code)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setMenuData(null)
          setError(err instanceof Error ? err.message : 'Could not load menu.')
          setLoadedCode(code)
        }
      })

    return () => {
      cancelled = true
    }
  }, [code])

  useEffect(() => {
    const el = cartSectionRef.current
    if (!el) return
    const observer = new IntersectionObserver(
      ([entry]) => setCartInView(entry.isIntersecting),
      { threshold: 0.15 }
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [menuData])

  const milkChoicesEnabled = menuData?.milk_choices_enabled !== false

  const itemMap = useMemo(() => {
    const map = new Map<string, MenuItem>()
    for (const item of menuData?.menu_items ?? []) {
      map.set(item.id, item)
    }
    return map
  }, [menuData])

  const groupedItems = useMemo(() => {
    const groups = new Map<string, MenuItem[]>()
    for (const item of menuData?.menu_items ?? []) {
      const cat = normalizeMenuCategory(item.category)
      const list = groups.get(cat) ?? []
      list.push(item)
      groups.set(cat, list)
    }
    const sortedKeys = sortMenuCategories(Array.from(groups.keys()))
    return sortedKeys.map((cat) => [cat, groups.get(cat) ?? []] as [string, MenuItem[]])
  }, [menuData])

  // Split categories into the designer's 2-column poster layout on larger screens:
  // Left column: COFFEE (first category), Right column: MATCHALOVERS, CHOCO-BLISS, etc.
  const { leftCategories, rightCategories } = useMemo(() => {
    if (groupedItems.length <= 1) {
      return { leftCategories: groupedItems, rightCategories: [] as typeof groupedItems }
    }
    return {
      leftCategories: [groupedItems[0]],
      rightCategories: groupedItems.slice(1),
    }
  }, [groupedItems])

  const cartDetails = useMemo(() => {
    return cart
      .map((entry) => {
        const item = itemMap.get(entry.menu_item_id)
        if (!item) return null
        return {
          ...entry,
          item,
          lineTotalCents: item.price_cents * entry.quantity,
        }
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
  }, [cart, itemMap])

  const totalItems = cartDetails.reduce((sum, entry) => sum + entry.quantity, 0)
  const subtotalCents = cartDetails.reduce((sum, entry) => sum + entry.lineTotalCents, 0)

  function getPendingQty(itemId: string): number {
    return pendingQtyByItem[itemId] ?? 1
  }

  function adjustPendingQty(itemId: string, delta: number) {
    setPendingQtyByItem((prev) => {
      const current = prev[itemId] ?? 1
      const next = Math.max(1, Math.min(99, current + delta))
      return { ...prev, [itemId]: next }
    })
  }

  function addUnitsToCart(itemId: string, units: CupModifiers[]) {
    setSubmitError(null)
    setCart((prev) => {
      const next = [...prev]
      for (const unit of units) {
        const effectiveMilk = milkChoicesEnabled ? unit.milk_choice : null
        const effectiveIce = unit.ice_level
        const key = buildCartKey(itemId, effectiveMilk, effectiveIce)
        const existingIndex = next.findIndex((c) => c.key === key)
        if (existingIndex >= 0) {
          const existing = next[existingIndex]
          next[existingIndex] = {
            ...existing,
            quantity: Math.min(99, existing.quantity + 1),
          }
        } else {
          next.push({
            key,
            menu_item_id: itemId,
            milk_choice: effectiveMilk,
            ice_level: effectiveIce,
            quantity: 1,
          })
        }
      }
      return next
    })
  }

  function updateCartEntryQuantity(key: string, delta: number) {
    setSubmitError(null)
    setCart((prev) => {
      const existing = prev.find((c) => c.key === key)
      if (!existing) return prev
      const nextQty = existing.quantity + delta
      if (nextQty <= 0) {
        return prev.filter((c) => c.key !== key)
      }
      return prev.map((c) =>
        c.key === key ? { ...c, quantity: Math.min(99, nextQty) } : c
      )
    })
  }

  function handleAddClick(item: MenuItem) {
    const count = getPendingQty(item.id)
    const iced = isIcedDrink(item.name, item.category)

    if (!milkChoicesEnabled && !iced) {
      addUnitsToCart(
        item.id,
        Array.from({ length: count }, () => ({ milk_choice: null, ice_level: null }))
      )
      setPendingQtyByItem((prev) => ({ ...prev, [item.id]: 1 }))
      return
    }

    const defaultCup: CupModifiers = {
      milk_choice: milkChoicesEnabled ? defaultMilkForDrink(item.name) : null,
      ice_level: iced ? ICE_LEVELS[0] : null,
    }
    setCustomizing({
      item,
      isIced: iced,
      applyToAll: false,
      cups: Array.from({ length: count }, () => ({ ...defaultCup })),
    })
  }

  function updateCupModifier(index: number, patch: Partial<CupModifiers>) {
    setCustomizing((prev) => {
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

  function handleToggleApplyToAll(checked: boolean) {
    setCustomizing((prev) => {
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

  function handleEditCartEntry(entry: CartEntry & { item: MenuItem }) {
    const iced = isIcedDrink(entry.item.name, entry.item.category)
    if (!milkChoicesEnabled && !iced) return

    setCustomizing({
      item: entry.item,
      isIced: iced,
      applyToAll: false,
      editingCartKey: entry.key,
      cups: Array.from({ length: entry.quantity }, () => ({
        milk_choice: milkChoicesEnabled ? entry.milk_choice : null,
        ice_level: iced ? (entry.ice_level ?? ICE_LEVELS[0]) : null,
      })),
    })
  }

  function handleConfirmCustomization() {
    if (!customizing) return

    if (customizing.editingCartKey) {
      const targetKey = customizing.editingCartKey
      const itemId = customizing.item.id
      const units = customizing.cups

      setSubmitError(null)
      setCart((prev) => {
        const originalIndex = prev.findIndex((c) => c.key === targetKey)
        const base = prev.filter((c) => c.key !== targetKey)
        const inserted: CartEntry[] = []

        for (const unit of units) {
          const effectiveMilk = milkChoicesEnabled ? unit.milk_choice : null
          const effectiveIce = unit.ice_level
          const key = buildCartKey(itemId, effectiveMilk, effectiveIce)

          const existingBaseIdx = base.findIndex((c) => c.key === key)
          if (existingBaseIdx >= 0) {
            base[existingBaseIdx] = {
              ...base[existingBaseIdx],
              quantity: Math.min(99, base[existingBaseIdx].quantity + 1),
            }
            continue
          }

          const existingInsertedIdx = inserted.findIndex((c) => c.key === key)
          if (existingInsertedIdx >= 0) {
            inserted[existingInsertedIdx] = {
              ...inserted[existingInsertedIdx],
              quantity: Math.min(99, inserted[existingInsertedIdx].quantity + 1),
            }
          } else {
            inserted.push({
              key,
              menu_item_id: itemId,
              milk_choice: effectiveMilk,
              ice_level: effectiveIce,
              quantity: 1,
            })
          }
        }

        if (inserted.length === 0) return base
        const insertAt = originalIndex >= 0 ? Math.min(originalIndex, base.length) : base.length
        return [...base.slice(0, insertAt), ...inserted, ...base.slice(insertAt)]
      })
      setCustomizing(null)
      return
    }

    addUnitsToCart(customizing.item.id, customizing.cups)
    setPendingQtyByItem((prev) => ({ ...prev, [customizing.item.id]: 1 }))
    setCustomizing(null)
  }

  function handleOpenReview(event: React.FormEvent) {
    event.preventDefault()
    setSubmitError(null)
    if (cartDetails.length === 0) {
      setSubmitError('Add at least one item to your cart.')
      return
    }
    if (!customerName.trim()) {
      setSubmitError('Please enter your name.')
      return
    }
    setShowReview(true)
  }

  async function handleConfirmOrder() {
    if (submitting) return
    setSubmitting(true)
    setSubmitError(null)

    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current =
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2)}`
    }

    try {
      const res = await fetch('/api/public/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customer_name: customerName.trim(),
          customer_note: customerNote.trim() || undefined,
          qr_code: code,
          idempotency_key: idempotencyKeyRef.current,
          items: cartDetails.map((c) => ({
            menu_item_id: c.menu_item_id,
            quantity: c.quantity,
            milk_choice: milkChoicesEnabled ? c.milk_choice : null,
            ice_level: c.ice_level,
          })),
        }),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok) {
        throw new Error(json?.error || 'Could not submit your order.')
      }

      navigate(`/order-status/${encodeURIComponent(json.order_number)}`, {
        state: { initialOrder: json },
      })
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Could not submit your order.')
      setShowReview(false)
    } finally {
      setSubmitting(false)
    }
  }

  function renderCategorySection([category, items]: [string, MenuItem[]]) {
    return (
      <section key={category} className="poster-section">
        <div className="poster-section-head">
          <h2 className="poster-category-title">{category}</h2>
          <div className="made-with-love-rule" aria-hidden="true">
            <span className="rule-line" />
            <span className="rule-text">MADE WITH LOVE</span>
            <span className="rule-line" />
          </div>
        </div>

        <div className="poster-item-list">
          {items.map((item) => {
            const pendingQty = getPendingQty(item.id)
            const itemCartEntries = cart.filter((c) => c.menu_item_id === item.id)
            const inCartCount = itemCartEntries.reduce((sum, c) => sum + c.quantity, 0)

            return (
              <article key={item.id} className="poster-item-row">
                <div className="poster-item-main">
                  <div className="poster-item-title-row">
                    <h3 className="poster-item-name">{item.name}</h3>
                    <span className="poster-item-price">{formatPrice(item.price_cents)}</span>
                  </div>
                  {item.description && (
                    <p className="muted menu-item-desc">{item.description}</p>
                  )}
                </div>

                <div className="menu-item-controls">
                  <div className="qty-stepper">
                    <button
                      type="button"
                      className="btn btn-sm qty-btn"
                      aria-label={`Decrease quantity for ${item.name}`}
                      disabled={pendingQty <= 1}
                      onClick={() => adjustPendingQty(item.id, -1)}
                    >
                      −
                    </button>
                    <span className="qty-value">{pendingQty}</span>
                    <button
                      type="button"
                      className="btn btn-sm qty-btn"
                      aria-label={`Increase quantity for ${item.name}`}
                      disabled={pendingQty >= 99}
                      onClick={() => adjustPendingQty(item.id, 1)}
                    >
                      +
                    </button>
                  </div>

                  <button
                    type="button"
                    className="btn btn-primary btn-sm poster-add-btn"
                    onClick={() => handleAddClick(item)}
                  >
                    Add
                  </button>
                </div>

                {inCartCount > 0 && (
                  <div className="muted milk-in-cart">
                    In order:{' '}
                    {itemCartEntries
                      .map((entry) => {
                        const mods = formatCartModifiers(
                          item,
                          entry.milk_choice,
                          entry.ice_level,
                          milkChoicesEnabled
                        )
                        return mods.length > 0
                          ? `${mods.join(', ')} × ${entry.quantity}`
                          : `${entry.quantity}`
                      })
                      .join(' · ')}
                  </div>
                )}
              </article>
            )
          })}
        </div>
      </section>
    )
  }

  if (loading) {
    return (
      <div className="page-container">
        <p className="muted">Loading menu...</p>
      </div>
    )
  }

  if (error || !menuData) {
    return (
      <div className="page-container stack">
        <div className="alert alert-danger">{error || 'Menu unavailable.'}</div>
        <Link to="/" className="btn">Back Home</Link>
      </div>
    )
  }

  return (
    <div className="page-container poster-page stack-lg">
      <header className="poster-hero">
        <TakeawayCupSketch className="poster-art poster-art-left" />

        <div className="poster-hero-center">
          <span className="poster-kicker">MADE WITH LOVE</span>
          <ArchedTitle text="OUR MENU" />
          <WavyDivider />
          {milkChoicesEnabled && (
            <p className="poster-milk-note muted">
              Milk choices: {MILK_CHOICES.join(' · ')}
            </p>
          )}
          <div className="poster-meta-row">
            {menuData.sales_week && (
              <span className="badge">{menuData.sales_week.week_label}</span>
            )}
            {menuData.weekly_code_lookup_enabled === true && (
              <Link to="/order-status" className="btn btn-sm">
                Find by Code
              </Link>
            )}
          </div>
        </div>

        <CoffeeBeanFriendSketch className="poster-art poster-art-right" />
      </header>

      {menuData.store_closed ? (
        <div className="card stack">
          <h2>Menu is currently closed</h2>
          <p className="muted">
            No items are active right now. Please check back when ordering opens.
          </p>
        </div>
      ) : (
        <>
          <div className="poster-columns">
            <div className="poster-col">
              {leftCategories.map(renderCategorySection)}
            </div>

            {rightCategories.length > 0 && (
              <div className="poster-col">
                {rightCategories.map(renderCategorySection)}
                <div className="poster-footer-art">
                  <BrewingTrioSketch className="poster-trio-svg" />
                </div>
              </div>
            )}
          </div>

          <section ref={cartSectionRef} className="card stack menu-cart">
            <div className="row-between">
              <h2>Your Order</h2>
              <span className="muted">{totalItems} {totalItems === 1 ? 'item' : 'items'}</span>
            </div>

            {cartDetails.length === 0 ? (
              <p className="muted">Your cart is empty. Tap Add on any drink above to customize.</p>
            ) : (
              <div className="stack-sm">
                {cartDetails.map((entry) => {
                  const canCustomize =
                    milkChoicesEnabled || isIcedDrink(entry.item.name, entry.item.category)
                  return (
                    <div key={entry.key} className="row-between cart-line">
                      <div className="stack-sm" style={{ gap: 2 }}>
                        <span className="cart-item-title">
                          {formatCartItemLabel(
                            entry.item,
                            entry.milk_choice,
                            entry.ice_level,
                            milkChoicesEnabled
                          )}{' '}
                          × {entry.quantity}
                        </span>
                        <span className="muted" style={{ fontSize: '0.82rem' }}>
                          {formatPrice(entry.item.price_cents)} each
                        </span>
                      </div>
                      <div className="row">
                        {canCustomize && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            aria-label={`Edit options for ${entry.item.name}`}
                            onClick={() => handleEditCartEntry(entry)}
                          >
                            Edit
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-sm qty-btn"
                          aria-label={`Remove one ${entry.item.name}`}
                          onClick={() => updateCartEntryQuantity(entry.key, -1)}
                        >
                          −
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm qty-btn"
                          aria-label={`Add one ${entry.item.name}`}
                          onClick={() => updateCartEntryQuantity(entry.key, 1)}
                        >
                          +
                        </button>
                        <span className="mono cart-line-price">{formatPrice(entry.lineTotalCents)}</span>
                      </div>
                    </div>
                  )
                })}
                <div className="row-between cart-total">
                  <strong>Subtotal</strong>
                  <strong className="mono">{formatPrice(subtotalCents)}</strong>
                </div>
              </div>
            )}

            <form className="stack" onSubmit={handleOpenReview}>
              <div className="field">
                <label htmlFor="customer-name">Your Name</label>
                <input
                  id="customer-name"
                  className="input"
                  type="text"
                  placeholder="Enter your name for pickup"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="customer-note">Order Note (optional)</label>
                <textarea
                  id="customer-note"
                  className="textarea"
                  placeholder="Extra hot, light sweetness, etc."
                  maxLength={500}
                  value={customerNote}
                  onChange={(e) => setCustomerNote(e.target.value)}
                />
              </div>

              {submitError && <div className="alert alert-danger">{submitError}</div>}

              <button
                type="submit"
                className="btn btn-primary"
                disabled={cartDetails.length === 0 || submitting}
              >
                Review Order ({formatPrice(subtotalCents)})
              </button>
            </form>
          </section>
        </>
      )}

      {totalItems > 0 && !cartInView && !showReview && !customizing && (
        <div className="floating-cart-bar">
          <button
            type="button"
            className="btn btn-primary floating-cart-btn"
            onClick={() => cartSectionRef.current?.scrollIntoView({ behavior: 'smooth' })}
          >
            Go to Order ({totalItems}) · {formatPrice(subtotalCents)}
          </button>
        </div>
      )}

      {customizing && (
        <DrinkCustomizeModal
          itemName={customizing.item.name}
          unitPriceCents={customizing.item.price_cents}
          isIced={customizing.isIced}
          milkChoicesEnabled={milkChoicesEnabled}
          cups={customizing.cups}
          applyToAll={customizing.applyToAll}
          confirmLabel={
            customizing.editingCartKey
              ? 'Save Changes'
              : `Add to Order (${formatPrice(customizing.item.price_cents * customizing.cups.length)})`
          }
          onToggleApplyToAll={handleToggleApplyToAll}
          onUpdateCup={updateCupModifier}
          onCancel={() => setCustomizing(null)}
          onConfirm={handleConfirmCustomization}
        />
      )}

      {showReview && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Review your order">
          <div className="card modal-card stack">
            <h2>Review Your Order</h2>
            <p>
              <strong>Name:</strong> {customerName.trim()}
            </p>
            {customerNote.trim() && (
              <p className="muted">
                <strong>Note:</strong> {customerNote.trim()}
              </p>
            )}

            <div className="stack-sm">
              {cartDetails.map((entry) => (
                <div key={entry.key} className="row-between cart-line">
                  <div>
                    <div className="cart-item-title">
                      {formatCartItemLabel(
                        entry.item,
                        entry.milk_choice,
                        entry.ice_level,
                        milkChoicesEnabled
                      )}
                    </div>
                    <div className="muted" style={{ fontSize: '0.85rem' }}>
                      {formatPrice(entry.item.price_cents)} each
                    </div>
                  </div>
                  <div className="row">
                    <button
                      type="button"
                      className="btn btn-sm qty-btn"
                      onClick={() => {
                        updateCartEntryQuantity(entry.key, -1)
                        if (cartDetails.length === 1 && entry.quantity === 1) {
                          setShowReview(false)
                        }
                      }}
                    >
                      −
                    </button>
                    <span className="qty-value">{entry.quantity}</span>
                    <button
                      type="button"
                      className="btn btn-sm qty-btn"
                      onClick={() => updateCartEntryQuantity(entry.key, 1)}
                    >
                      +
                    </button>
                  </div>
                </div>
              ))}
              <div className="row-between cart-total">
                <strong>Total</strong>
                <strong className="mono">{formatPrice(subtotalCents)}</strong>
              </div>
            </div>

            <div className="row-between">
              <button
                type="button"
                className="btn"
                disabled={submitting}
                onClick={() => setShowReview(false)}
              >
                Back to Menu
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={submitting || cartDetails.length === 0}
                onClick={handleConfirmOrder}
              >
                {submitting ? 'Submitting...' : 'Confirm Order'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
