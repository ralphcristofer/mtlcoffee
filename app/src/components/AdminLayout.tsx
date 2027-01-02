import { useEffect, useState } from 'react'
import { Navigate, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { adminFetch } from '../lib/api'
import { useScopedTheme } from '../lib/useScopedTheme'
import { ThemeIconButton } from './ThemeToggle'
import './AdminLayout.css'

export function AdminLayout() {
  const { user, profile, loading, signOut } = useAuth()
  const { theme, toggleTheme } = useScopedTheme('admin', 'dark')
  const location = useLocation()
  const [kpiTabEnabled, setKpiTabEnabled] = useState(true)
  const [chartsTabEnabled, setChartsTabEnabled] = useState(true)

  useEffect(() => {
    if (!user || !profile || profile.role === 'super') return

    let cancelled = false
    adminFetch('/api/admin/features')
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!cancelled && json) {
          setKpiTabEnabled(json.admin_kpi_tab_enabled !== false)
          setChartsTabEnabled(json.admin_charts_tab_enabled !== false)
        }
      })
      .catch(() => {})

    return () => {
      cancelled = true
    }
  }, [profile, user])

  if (loading) {
    return (
      <div className="page-container">
        <p className="muted">Loading...</p>
      </div>
    )
  }

  if (!user || !profile) {
    return <Navigate to="/admin/login" replace />
  }

  if (profile.role === 'super') {
    return <Navigate to="/super/kpi" replace />
  }

  if (location.pathname === '/admin') {
    return <Navigate to={kpiTabEnabled ? '/admin/kpi' : '/admin/orders'} replace />
  }

  if (!kpiTabEnabled && location.pathname === '/admin/kpi') {
    return <Navigate to="/admin/orders" replace />
  }

  if (!chartsTabEnabled && location.pathname === '/admin/charts') {
    return <Navigate to="/admin/orders" replace />
  }

  return (
    <div className="admin-shell">
      <header className="admin-nav">
        <div className="admin-nav-inner">
          <div className="row">
            <span className="admin-brand">MTL Coffee Admin</span>
            <nav className="admin-links">
              {kpiTabEnabled && (
                <NavLink
                  to="/admin/kpi"
                  className={({ isActive }) => (isActive ? 'admin-link active' : 'admin-link')}
                >
                  KPI
                </NavLink>
              )}
              {chartsTabEnabled && (
                <NavLink
                  to="/admin/charts"
                  className={({ isActive }) => (isActive ? 'admin-link active' : 'admin-link')}
                >
                  Charts
                </NavLink>
              )}
              <NavLink
                to="/admin/orders"
                className={({ isActive }) => (isActive ? 'admin-link active' : 'admin-link')}
              >
                Orders
              </NavLink>
              <NavLink
                to="/admin/reports"
                className={({ isActive }) => (isActive ? 'admin-link active' : 'admin-link')}
              >
                Reports
              </NavLink>
              {profile.role === 'admin' && (
                <NavLink
                  to="/admin/menu"
                  className={({ isActive }) => (isActive ? 'admin-link active' : 'admin-link')}
                >
                  Menu
                </NavLink>
              )}
            </nav>
          </div>
          <div className="row">
            <ThemeIconButton
              theme={theme}
              onToggle={toggleTheme}
              className="nav-theme-icon-btn"
            />
            <span className="admin-role">{profile.role}</span>
            <button type="button" className="btn btn-sm admin-signout" onClick={signOut}>
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="admin-container">
        <Outlet />
      </main>
    </div>
  )
}
