import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './lib/auth'

const HomePage = lazy(() => import('./pages/HomePage').then((m) => ({ default: m.HomePage })))
const CustomerShell = lazy(() => import('./pages/CustomerShell').then((m) => ({ default: m.CustomerShell })))
const CurrentOrdersPage = lazy(() => import('./pages/CurrentOrdersPage').then((m) => ({ default: m.CurrentOrdersPage })))
const OrderStatusPage = lazy(() => import('./pages/OrderStatusPage').then((m) => ({ default: m.OrderStatusPage })))
const NotFoundPage = lazy(() => import('./pages/NotFoundPage').then((m) => ({ default: m.NotFoundPage })))
const LoginPage = lazy(() => import('./pages/admin/LoginPage').then((m) => ({ default: m.LoginPage })))
const AdminLayout = lazy(() => import('./components/AdminLayout').then((m) => ({ default: m.AdminLayout })))
const SuperLayout = lazy(() => import('./components/SuperLayout').then((m) => ({ default: m.SuperLayout })))
const KpiPage = lazy(() => import('./pages/admin/KpiPage').then((m) => ({ default: m.KpiPage })))
const ChartsPage = lazy(() => import('./pages/admin/ChartsPage').then((m) => ({ default: m.ChartsPage })))
const OrdersPage = lazy(() => import('./pages/admin/OrdersPage').then((m) => ({ default: m.OrdersPage })))
const MenuManagementPage = lazy(() => import('./pages/admin/MenuManagementPage').then((m) => ({ default: m.MenuManagementPage })))
const MenuItemFormPage = lazy(() => import('./pages/admin/MenuItemFormPage').then((m) => ({ default: m.MenuItemFormPage })))
const ReportsPage = lazy(() => import('./pages/admin/ReportsPage').then((m) => ({ default: m.ReportsPage })))
const SuperFeaturePage = lazy(() => import('./pages/admin/SuperFeaturePage').then((m) => ({ default: m.SuperFeaturePage })))

function PageLoading() {
  return (
    <div className="page-container">
      <p className="muted">Loading...</p>
    </div>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Suspense fallback={<PageLoading />}>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/q/:code" element={<CustomerShell />} />
            <Route path="/live-orders" element={<CurrentOrdersPage />} />
            <Route path="/order-status" element={<OrderStatusPage />} />
            <Route path="/order-status/:orderNumber" element={<OrderStatusPage />} />

            <Route path="/admin/login" element={<LoginPage />} />
            <Route path="/admin" element={<AdminLayout />}>
              <Route path="kpi" element={<KpiPage />} />
              <Route path="charts" element={<ChartsPage />} />
              <Route path="orders" element={<OrdersPage />} />
              <Route path="menu" element={<MenuManagementPage />} />
              <Route path="menu/new" element={<MenuItemFormPage />} />
              <Route path="menu/:id/edit" element={<MenuItemFormPage />} />
              <Route path="reports" element={<ReportsPage />} />
            </Route>

            <Route path="/super" element={<SuperLayout />}>
              <Route index element={<Navigate to="/super/kpi" replace />} />
              <Route path="kpi" element={<KpiPage />} />
              <Route path="charts" element={<ChartsPage />} />
              <Route path="orders" element={<OrdersPage />} />
              <Route path="reports" element={<ReportsPage />} />
              <Route path="menu" element={<MenuManagementPage />} />
              <Route path="menu/new" element={<MenuItemFormPage />} />
              <Route path="menu/:id/edit" element={<MenuItemFormPage />} />
              <Route path="feature" element={<SuperFeaturePage />} />
            </Route>

            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </AuthProvider>
  )
}
