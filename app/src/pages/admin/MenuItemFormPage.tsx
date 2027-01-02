import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { adminFetch } from '../../lib/api'
import { COFFEE_CATEGORIES, normalizeMenuCategory } from '../../lib/format'

export function MenuItemFormPage() {
  const { id } = useParams<{ id?: string }>()
  const location = useLocation()
  const navigate = useNavigate()
  const isEdit = Boolean(id)
  const menuBasePath = location.pathname.startsWith('/super') ? '/super/menu' : '/admin/menu'

  const [name, setName] = useState('')
  const [category, setCategory] = useState<string>(COFFEE_CATEGORIES[0])
  const [description, setDescription] = useState('')
  const [priceDollars, setPriceDollars] = useState('')
  const [isActive, setIsActive] = useState(true)
  const [loading, setLoading] = useState(isEdit)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!id) return
    let cancelled = false

    adminFetch(`/api/admin/menu-items/${id}`)
      .then(async (res) => {
        const json = await res.json().catch(() => null)
        if (!res.ok) throw new Error(json?.error || 'Could not load item')
        return json.item
      })
      .then((item) => {
        if (cancelled) return
        setName(item.name)
        setCategory(normalizeMenuCategory(item.category))
        setDescription(item.description || '')
        setPriceDollars((item.price_cents / 100).toFixed(2))
        setIsActive(Boolean(item.is_active))
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Could not load item')
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [id])

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    setError(null)

    const parsed = Number.parseFloat(priceDollars)
    if (Number.isNaN(parsed) || parsed < 0) {
      setError('Enter a valid price (e.g. 4.50).')
      return
    }

    const priceCents = Math.round(parsed * 100)
    setSaving(true)

    try {
      const url = isEdit ? `/api/admin/menu-items/${id}` : '/api/admin/menu-items'
      const res = await adminFetch(url, {
        method: isEdit ? 'PATCH' : 'POST',
        body: JSON.stringify({
          name: name.trim(),
          category: category.trim(),
          description: description.trim() || null,
          price_cents: priceCents,
          is_active: isActive,
        }),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok) throw new Error(json?.error || 'Could not save menu item')
      navigate(menuBasePath)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save menu item')
      setSaving(false)
    }
  }

  if (loading) {
    return <p className="muted">Loading item...</p>
  }

  return (
    <div style={{ maxWidth: 560 }} className="stack">
      <div className="row-between">
        <h1>{isEdit ? 'Edit Menu Item' : 'New Menu Item'}</h1>
        <Link to={menuBasePath} className="btn btn-sm">Back to Menu</Link>
      </div>

      <form className="card stack" onSubmit={handleSubmit}>
        <div className="field">
          <label htmlFor="item-name">Name</label>
          <input
            id="item-name"
            className="input"
            type="text"
            required
            placeholder="e.g. Caffe Latte"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>

        <div className="field">
          <label htmlFor="item-category">Category</label>
          <select
            id="item-category"
            className="select"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            {COFFEE_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>{cat}</option>
            ))}
          </select>
        </div>

        <div className="field">
          <label htmlFor="item-description">Description</label>
          <textarea
            id="item-description"
            className="textarea"
            placeholder="Short description shown on the menu"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>

        <div className="field">
          <label htmlFor="item-price">Price ($ CAD)</label>
          <input
            id="item-price"
            className="input mono"
            type="number"
            step="0.01"
            min="0"
            required
            placeholder="5.25"
            value={priceDollars}
            onChange={(e) => setPriceDollars(e.target.value)}
          />
        </div>

        <label className="row" style={{ cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={isActive}
            onChange={(e) => setIsActive(e.target.checked)}
          />
          <span>Active (visible to customers)</span>
        </label>

        {error && <div className="alert alert-danger">{error}</div>}

        <div className="row-between">
          <Link to={menuBasePath} className="btn">Cancel</Link>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Saving...' : isEdit ? 'Save Changes' : 'Create Item'}
          </button>
        </div>
      </form>
    </div>
  )
}
