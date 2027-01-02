import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArchedTitle, CoffeeBeanFriendSketch, WavyDivider } from '../components/MenuArtwork'
import { useScopedTheme } from '../lib/useScopedTheme'
import './HomePage.css'

export function HomePage() {
  useScopedTheme('customer', 'light')
  const [liveStatusEnabled, setLiveStatusEnabled] = useState(true)
  const [weeklyCodeEnabled, setWeeklyCodeEnabled] = useState(false)

  useEffect(() => {
    let cancelled = false
    fetch('/api/public/store')
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!cancelled && json) {
          if (typeof json.live_order_status_enabled === 'boolean') {
            setLiveStatusEnabled(json.live_order_status_enabled)
          }
          if (typeof json.weekly_code_lookup_enabled === 'boolean') {
            setWeeklyCodeEnabled(json.weekly_code_lookup_enabled)
          }
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <div className="home-wrap">
      <div className="home-card card stack">
        <span className="home-kicker">MADE WITH LOVE</span>
        <div className="home-hero-title">
          <ArchedTitle text="MTL COFFEE" />
          <WavyDivider />
        </div>
        <CoffeeBeanFriendSketch className="home-mascot" />
        <p className="muted home-subtitle">
          Coffee, Matchalovers &amp; Choco-Bliss crafted fresh for pickup.
        </p>
        <div className="stack-sm">
          <Link to="/q/main" className="btn btn-primary">
            View Our Menu
          </Link>
          {liveStatusEnabled && (
            <Link to="/live-orders" className="btn">
              Live Order Status
            </Link>
          )}
          {weeklyCodeEnabled && (
            <Link to="/order-status" className="btn">
              Find Order by Code
            </Link>
          )}
        </div>
        <div className="home-footer">
          <Link to="/admin/login" className="muted home-admin-link">
            Staff / Admin Sign In
          </Link>
        </div>
      </div>
    </div>
  )
}
