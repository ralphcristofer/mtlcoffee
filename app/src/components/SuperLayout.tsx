import { Navigate, NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { useScopedTheme } from '../lib/useScopedTheme'
import { ThemeIconButton } from './ThemeToggle'
import './AdminLayout.css'

export function SuperLayout() {
  const { user, profile, loading, signOut } = useAuth()
  const { theme, toggleTheme } = useScopedTheme('super', 'dark')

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

  if (profile.role !== 'super') {
    return <Navigate to="/admin/orders" replace />
  }

  return (
    <div className="admin-shell">
      <header className="admin-nav admin-nav--super">
        <div className="admin-nav-inner">
          <div className="row">
            <span className="admin-brand">MTL Coffee Super</span>
            <nav className="admin-links">
              <NavLink
                to="/super/kpi"
                className={({ isActive }) => (isActive ? 'admin-link active' : 'admin-link')}
              >
                KPI
              </NavLink>
              <NavLink
                to="/super/charts"
                className={({ isActive }) => (isActive ? 'admin-link active' : 'admin-link')}
              >
                Charts
              </NavLink>
              <NavLink
                to="/super/orders"
                className={({ isActive }) => (isActive ? 'admin-link active' : 'admin-link')}
              >
                Orders
              </NavLink>
              <NavLink
                to="/super/reports"
                className={({ isActive }) => (isActive ? 'admin-link active' : 'admin-link')}
              >
                Reports
              </NavLink>
              <NavLink
                to="/super/menu"
                className={({ isActive }) => (isActive ? 'admin-link active' : 'admin-link')}
              >
                Menu
              </NavLink>
              <NavLink
                to="/super/feature"
                className={({ isActive }) => (isActive ? 'admin-link active' : 'admin-link')}
              >
                Feature
              </NavLink>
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
