import { Link } from 'react-router-dom'

export function NotFoundPage() {
  return (
    <div className="page-container">
      <div className="card stack">
        <h1>Page Not Found</h1>
        <p className="muted">The page you are looking for does not exist.</p>
        <div>
          <Link to="/" className="btn btn-primary">Go Home</Link>
        </div>
      </div>
    </div>
  )
}
