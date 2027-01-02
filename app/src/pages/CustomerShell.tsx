import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { useScopedTheme } from '../lib/useScopedTheme'
import { ThemeIconButton } from '../components/ThemeToggle'
import { MenuPage } from './MenuPage'
import { CurrentOrdersPage } from './CurrentOrdersPage'
import './CustomerShell.css'

type CustomerTab = 'menu' | 'live'

export function CustomerShell() {
  const { code = 'main' } = useParams<{ code: string }>()
  const { theme, toggleTheme } = useScopedTheme('customer', 'light')
  const [activeTab, setActiveTab] = useState<CustomerTab>('menu')
  const [liveStatusEnabled, setLiveStatusEnabled] = useState(true)

  useEffect(() => {
    let cancelled = false
    fetch('/api/public/store')
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!cancelled && json && typeof json.live_order_status_enabled === 'boolean') {
          setLiveStatusEnabled(json.live_order_status_enabled)
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  const effectiveTab: CustomerTab = liveStatusEnabled ? activeTab : 'menu'

  return (
    <div className="customer-shell">
      <nav className="customer-tabs-bar" aria-label="Storefront view">
        <div
          className={`customer-tabs-inner ${
            liveStatusEnabled ? 'customer-tabs-inner--split' : 'customer-tabs-inner--single'
          }`}
        >
          {liveStatusEnabled ? (
            <>
              <button
                type="button"
                className={`customer-tab ${effectiveTab === 'menu' ? 'active' : ''}`}
                onClick={() => setActiveTab('menu')}
              >
                Menu
              </button>
              <ThemeIconButton theme={theme} onToggle={toggleTheme} />
              <button
                type="button"
                className={`customer-tab ${effectiveTab === 'live' ? 'active' : ''}`}
                onClick={() => setActiveTab('live')}
              >
                Live Order Status
              </button>
            </>
          ) : (
            <ThemeIconButton theme={theme} onToggle={toggleTheme} />
          )}
        </div>
      </nav>

      {effectiveTab === 'menu' ? (
        <MenuPage key={code} codeOverride={code} />
      ) : (
        <div className="page-container">
          <CurrentOrdersPage embedded />
        </div>
      )}
    </div>
  )
}
