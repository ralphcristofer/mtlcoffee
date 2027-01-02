import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { initializeSupabase } from './lib/supabase'

const rootElement = document.getElementById('root')
if (!rootElement) {
  throw new Error('Root element not found')
}
const root = createRoot(rootElement)

function renderError(message: string) {
  root.render(
    <StrictMode>
      <div className="page-container">
        <div className="card stack">
          <h1>Configuration Required</h1>
          <p className="muted">{message}</p>
        </div>
      </div>
    </StrictMode>
  )
}

async function bootstrap() {
  try {
    await initializeSupabase()
    root.render(
      <StrictMode>
        <App />
      </StrictMode>
    )
  } catch (error) {
    renderError(error instanceof Error ? error.message : 'Failed to start application.')
  }
}

void bootstrap()
