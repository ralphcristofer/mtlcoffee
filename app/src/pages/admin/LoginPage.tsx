import { useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { useAuth } from '../../lib/auth'
import { useScopedTheme } from '../../lib/useScopedTheme'

export function LoginPage() {
  useScopedTheme('admin', 'dark')
  const { user, profile, loading, signIn } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  if (!loading && user && profile) {
    return <Navigate to={profile.role === 'super' ? '/super/kpi' : '/admin/orders'} replace />
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    setSubmitting(true)
    setError(null)
    const result = await signIn(email.trim(), password)
    if (result.error) {
      setError(result.error)
      setSubmitting(false)
    }
  }

  return (
    <div className="page-container" style={{ maxWidth: 440, paddingTop: 48 }}>
      <form className="card stack" onSubmit={handleSubmit}>
        <div className="stack-sm">
          <h1>Admin Sign In</h1>
          <p className="muted">MTL Coffee staff & admin access</p>
        </div>

        <div className="field">
          <label htmlFor="email">Email</label>
          <input
            id="email"
            className="input"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>

        <div className="field">
          <label htmlFor="password">Password</label>
          <input
            id="password"
            className="input"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>

        {error && <div className="alert alert-danger">{error}</div>}

        <button type="submit" className="btn btn-primary" disabled={submitting}>
          {submitting ? 'Signing in...' : 'Sign In'}
        </button>

        <Link to="/" className="muted" style={{ fontSize: '0.875rem', textAlign: 'center' }}>
          Back to storefront
        </Link>
      </form>
    </div>
  )
}
