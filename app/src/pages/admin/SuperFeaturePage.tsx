import { useEffect, useState } from 'react'
import { adminFetch } from '../../lib/api'
import './SuperFeaturePage.css'

interface FeatureFlags {
  admin_kpi_tab_enabled: boolean
  admin_charts_tab_enabled: boolean
  live_order_status_enabled: boolean
  weekly_code_lookup_enabled: boolean
  admin_oldest_first_enabled: boolean
  milk_choices_enabled: boolean
}

const FEATURE_ITEMS: Array<{
  key: keyof FeatureFlags
  title: string
  description: string
}> = [
  {
    key: 'admin_kpi_tab_enabled',
    title: 'Admin KPI Tab',
    description: 'Show or hide the KPI dashboard tab in the Admin navigation bar.',
  },
  {
    key: 'admin_charts_tab_enabled',
    title: 'Admin Charts Tab',
    description: 'Show or hide the visual Charts tab next to KPI in the Admin navigation bar.',
  },
  {
    key: 'live_order_status_enabled',
    title: 'Live Order Status',
    description: 'Show the real-time Live Orders queue on the storefront and menu tabs.',
  },
  {
    key: 'weekly_code_lookup_enabled',
    title: 'Weekly 4-Character Code Lookup',
    description: 'Show the 4-character weekly lookup code on receipts and allow code-based order search.',
  },
  {
    key: 'admin_oldest_first_enabled',
    title: 'Admin Orders — Default Oldest First',
    description: 'Default Admin Orders sorting to oldest orders first (turn off for newest first).',
  },
  {
    key: 'milk_choices_enabled',
    title: 'Milk Choices (Whole / Oat / Half n Half)',
    description: 'Enable customer milk choice selection on drink orders.',
  },
]

export function SuperFeaturePage() {
  const [flags, setFlags] = useState<FeatureFlags>({
    admin_kpi_tab_enabled: true,
    admin_charts_tab_enabled: true,
    live_order_status_enabled: true,
    weekly_code_lookup_enabled: false,
    admin_oldest_first_enabled: true,
    milk_choices_enabled: true,
  })
  const [loading, setLoading] = useState(true)
  const [savingKey, setSavingKey] = useState<keyof FeatureFlags | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    adminFetch('/api/admin/features')
      .then(async (res) => {
        const json = await res.json().catch(() => null)
        if (!res.ok) throw new Error(json?.error || 'Failed to load feature settings')
        return json as FeatureFlags
      })
      .then((json) => {
        if (!cancelled) {
          setFlags({
            admin_kpi_tab_enabled: json.admin_kpi_tab_enabled !== false,
            admin_charts_tab_enabled: json.admin_charts_tab_enabled !== false,
            live_order_status_enabled: json.live_order_status_enabled !== false,
            weekly_code_lookup_enabled: json.weekly_code_lookup_enabled === true,
            admin_oldest_first_enabled: json.admin_oldest_first_enabled !== false,
            milk_choices_enabled: json.milk_choices_enabled !== false,
          })
          setError(null)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load feature settings')
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [])

  async function toggleFlag(key: keyof FeatureFlags) {
    if (savingKey) return
    const previous = flags
    const nextValue = !flags[key]
    setFlags((prev) => ({ ...prev, [key]: nextValue }))
    setSavingKey(key)
    setError(null)

    try {
      const res = await adminFetch('/api/admin/features', {
        method: 'PATCH',
        body: JSON.stringify({ [key]: nextValue }),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok) throw new Error(json?.error || 'Failed to update feature flag')
      setFlags({
        admin_kpi_tab_enabled: json.admin_kpi_tab_enabled !== false,
        admin_charts_tab_enabled: json.admin_charts_tab_enabled !== false,
        live_order_status_enabled: json.live_order_status_enabled !== false,
        weekly_code_lookup_enabled: json.weekly_code_lookup_enabled === true,
        admin_oldest_first_enabled: json.admin_oldest_first_enabled !== false,
        milk_choices_enabled: json.milk_choices_enabled !== false,
      })
    } catch (err) {
      setFlags(previous)
      setError(err instanceof Error ? err.message : 'Failed to update feature flag')
    } finally {
      setSavingKey(null)
    }
  }

  return (
    <div className="stack-lg">
      <div className="stack-sm">
        <h1>Feature Flags</h1>
        <p className="muted">
          Enable or disable modules across the storefront and admin dashboard.
        </p>
      </div>

      {error && <div className="alert alert-danger">{error}</div>}

      {loading ? (
        <p className="muted">Loading feature settings...</p>
      ) : (
        <div className="stack">
          {FEATURE_ITEMS.map((item) => {
            const enabled = flags[item.key]
            const isSaving = savingKey === item.key
            return (
              <section key={item.key} className="card feature-row">
                <div className="stack-sm" style={{ flex: 1 }}>
                  <div className="row">
                    <h2>{item.title}</h2>
                    <span className={`badge ${enabled ? 'badge-success' : ''}`}>
                      {enabled ? 'Enabled' : 'Disabled'}
                    </span>
                  </div>
                  <p className="muted" style={{ fontSize: '0.9rem' }}>
                    {item.description}
                  </p>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={enabled}
                  aria-label={`${enabled ? 'Disable' : 'Enable'} ${item.title}`}
                  className={`feature-switch ${enabled ? 'is-on' : ''}`}
                  disabled={savingKey !== null}
                  onClick={() => void toggleFlag(item.key)}
                >
                  <span className="feature-switch-track" aria-hidden="true">
                    <span className="feature-switch-knob" />
                  </span>
                  <span>{isSaving ? 'Saving...' : enabled ? 'On' : 'Off'}</span>
                </button>
              </section>
            )
          })}
        </div>
      )}
    </div>
  )
}
