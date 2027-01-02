import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { adminFetch } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import {
  COFFEE_CATEGORIES,
  formatPrice,
  normalizeMenuCategory,
  sortMenuCategories,
  type CoffeeCategory,
} from '../../lib/format'
import './MenuManagementPage.css'

interface MenuItem {
  id: string
  category: string
  name: string
  description: string | null
  price_cents: number
  is_active: boolean
  display_order: number
}

type CategoryFilter = 'ALL' | CoffeeCategory

export function MenuManagementPage() {
  const { profile } = useAuth()
  const location = useLocation()
  const menuBasePath = location.pathname.startsWith('/super') ? '/super/menu' : '/admin/menu'
  const [items, setItems] = useState<MenuItem[]>([])
  const [tab, setTab] = useState<'active' | 'inactive'>('active')
  const [selectedCategory, setSelectedCategory] = useState<CategoryFilter>('ALL')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const loadItems = useCallback(async () => {
    try {
      const res = await adminFetch('/api/admin/menu-items')
      const json = await res.json().catch(() => null)
      if (!res.ok) throw new Error(json?.error || 'Failed to load menu items')
      setItems(json.items ?? [])
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load menu items')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    adminFetch('/api/admin/menu-items')
      .then(async (res) => {
        const json = await res.json().catch(() => null)
        if (!res.ok) throw new Error(json?.error || 'Failed to load menu items')
        return (json.items ?? []) as MenuItem[]
      })
      .then((list) => {
        if (!cancelled) {
          setItems(list)
          setError(null)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load menu items')
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const activeItems = useMemo(() => items.filter((i) => i.is_active), [items])
  const inactiveItems = useMemo(() => items.filter((i) => !i.is_active), [items])
  const tabItems = tab === 'active' ? activeItems : inactiveItems

  const categoryCounts = useMemo(() => {
    const counts: Record<CoffeeCategory, number> = {
      COFFEE: 0,
      MATCHALOVERS: 0,
      'CHOCO-BLISS': 0,
      OTHERS: 0,
    }
    for (const item of tabItems) {
      const cat = normalizeMenuCategory(item.category)
      counts[cat] += 1
    }
    return counts
  }, [tabItems])

  const groupedSections = useMemo(() => {
    const map = new Map<CoffeeCategory, MenuItem[]>()
    for (const item of tabItems) {
      const cat = normalizeMenuCategory(item.category)
      if (selectedCategory !== 'ALL' && cat !== selectedCategory) continue
      const list = map.get(cat) ?? []
      list.push(item)
      map.set(cat, list)
    }
    const sortedKeys = sortMenuCategories(Array.from(map.keys())) as CoffeeCategory[]
    return sortedKeys.map((cat) => [cat, map.get(cat) ?? []] as [CoffeeCategory, MenuItem[]])
  }, [tabItems, selectedCategory])

  if (profile?.role !== 'admin' && profile?.role !== 'super') {
    return (
      <div className="card">
        <p className="muted">Only admins or super users can manage menu items.</p>
      </div>
    )
  }

  async function toggleActive(item: MenuItem) {
    setBusy(true)
    setError(null)
    try {
      const res = await adminFetch(`/api/admin/menu-items/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: !item.is_active }),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok) throw new Error(json?.error || 'Could not update item')
      setItems((prev) => prev.map((i) => (i.id === item.id ? json.item : i)))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update item')
    } finally {
      setBusy(false)
    }
  }

  async function moveItemWithinSection(
    sectionItems: MenuItem[],
    index: number,
    direction: -1 | 1
  ) {
    const targetIndex = index + direction
    if (targetIndex < 0 || targetIndex >= sectionItems.length) return

    const reorderedSection = [...sectionItems]
    const [moved] = reorderedSection.splice(index, 1)
    reorderedSection.splice(targetIndex, 0, moved)

    // Rebuild display_order across the current tab preserving category section order
    const reorderedSectionCategory = normalizeMenuCategory(moved.category)
    const sectionMap = new Map<CoffeeCategory, MenuItem[]>()
    for (const item of tabItems) {
      const cat = normalizeMenuCategory(item.category)
      const list = sectionMap.get(cat) ?? []
      list.push(item)
      sectionMap.set(cat, list)
    }
    sectionMap.set(reorderedSectionCategory, reorderedSection)

    const orderedCategories = sortMenuCategories(
      Array.from(sectionMap.keys())
    ) as CoffeeCategory[]
    const flattened = orderedCategories.flatMap((cat) => sectionMap.get(cat) ?? [])
    const payload = flattened.map((item, idx) => ({
      id: item.id,
      display_order: idx + 1,
    }))

    setBusy(true)
    setError(null)
    try {
      const res = await adminFetch('/api/admin/menu-items/reorder', {
        method: 'PATCH',
        body: JSON.stringify({ items: payload }),
      })
      if (!res.ok) throw new Error('Could not reorder menu')
      await loadItems()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reorder menu')
    } finally {
      setBusy(false)
    }
  }

  async function deactivateAll() {
    if (!window.confirm('Deactivate all active menu items (closes customer ordering)?')) return
    setBusy(true)
    setError(null)
    try {
      await Promise.all(
        activeItems.map((item) =>
          adminFetch(`/api/admin/menu-items/${item.id}`, {
            method: 'PATCH',
            body: JSON.stringify({ is_active: false }),
          })
        )
      )
      await loadItems()
    } catch {
      setError('Failed to deactivate some items.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="stack-lg">
      <div className="row-between">
        <h1>Menu Management</h1>
        <div className="row">
          <button
            type="button"
            className="btn btn-sm btn-danger"
            disabled={busy || activeItems.length === 0}
            onClick={() => void deactivateAll()}
          >
            Close Store
          </button>
          <Link to={`${menuBasePath}/new`} className="btn btn-sm btn-primary">
            + Add Item
          </Link>
        </div>
      </div>

      {error && <div className="alert alert-danger">{error}</div>}

      <div className="tabs">
        <button
          type="button"
          className={`tab-btn ${tab === 'active' ? 'active' : ''}`}
          onClick={() => setTab('active')}
        >
          Active Menu ({activeItems.length})
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'inactive' ? 'active' : ''}`}
          onClick={() => setTab('inactive')}
        >
          Inactive ({inactiveItems.length})
        </button>
      </div>

      <div className="menu-tag-filters" role="tablist" aria-label="Filter menu by tag">
        <button
          type="button"
          role="tab"
          aria-selected={selectedCategory === 'ALL'}
          className={`menu-tag-pill ${selectedCategory === 'ALL' ? 'active' : ''}`}
          onClick={() => setSelectedCategory('ALL')}
        >
          All Tags ({tabItems.length})
        </button>
        {COFFEE_CATEGORIES.map((category) => (
          <button
            key={category}
            type="button"
            role="tab"
            aria-selected={selectedCategory === category}
            className={`menu-tag-pill ${selectedCategory === category ? 'active' : ''}`}
            onClick={() => setSelectedCategory(category)}
          >
            {category} ({categoryCounts[category]})
          </button>
        ))}
      </div>

      {loading ? (
        <p className="muted">Loading menu...</p>
      ) : groupedSections.length === 0 ? (
        <div className="card">
          <p className="muted">
            {selectedCategory === 'ALL'
              ? 'No items in this list.'
              : `No ${tab} items under ${selectedCategory}.`}
          </p>
        </div>
      ) : (
        <div className="stack-lg">
          {groupedSections.map(([category, sectionItems]) => (
            <section key={category} className="stack-sm">
              <div className="menu-mgmt-section-head row-between">
                <div className="row">
                  <h2 className="menu-mgmt-section-title">{category}</h2>
                  <span className="badge">{sectionItems.length}</span>
                </div>
                {category === 'OTHERS' && (
                  <span className="muted" style={{ fontSize: '0.82rem' }}>
                    Fallback tag for unassigned items
                  </span>
                )}
              </div>

              <div className="stack-sm">
                {sectionItems.map((item, idx) => (
                  <article key={item.id} className="card menu-mgmt-row">
                    <div className="stack-sm" style={{ flex: 1 }}>
                      <div className="row">
                        <h3>{item.name}</h3>
                        <span className="badge">{normalizeMenuCategory(item.category)}</span>
                        <span className="mono">{formatPrice(item.price_cents)}</span>
                      </div>
                      {item.description && (
                        <p className="muted" style={{ fontSize: '0.875rem' }}>
                          {item.description}
                        </p>
                      )}
                    </div>

                    <div className="row">
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={busy || idx === 0}
                        aria-label={`Move ${item.name} up`}
                        onClick={() => void moveItemWithinSection(sectionItems, idx, -1)}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={busy || idx === sectionItems.length - 1}
                        aria-label={`Move ${item.name} down`}
                        onClick={() => void moveItemWithinSection(sectionItems, idx, 1)}
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={item.is_active}
                        aria-label={`${item.is_active ? 'Deactivate' : 'Activate'} ${item.name}`}
                        className={`menu-item-switch ${item.is_active ? 'is-on' : ''}`}
                        disabled={busy}
                        onClick={() => void toggleActive(item)}
                      >
                        <span className="menu-item-switch-track" aria-hidden="true">
                          <span className="menu-item-switch-knob" />
                        </span>
                        <span className="menu-item-switch-label">
                          {item.is_active ? 'On' : 'Off'}
                        </span>
                      </button>
                      <Link to={`${menuBasePath}/${item.id}/edit`} className="btn btn-sm">
                        Edit
                      </Link>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
