import { useCallback, useEffect, useState } from 'react'

export type ThemeScope = 'customer' | 'admin' | 'super'
export type ThemeMode = 'light' | 'dark'

function storageKey(scope: ThemeScope): string {
  return `mtlcoffee:theme:${scope}`
}

function readStoredTheme(scope: ThemeScope, defaultMode: ThemeMode): ThemeMode {
  try {
    const saved = window.localStorage.getItem(storageKey(scope))
    if (saved === 'light' || saved === 'dark') {
      return saved
    }
  } catch {
    // Ignore storage access errors
  }
  return defaultMode
}

export function useScopedTheme(
  scope: ThemeScope,
  defaultMode: ThemeMode,
  enabled = true
) {
  const [theme, setThemeState] = useState<ThemeMode>(() =>
    readStoredTheme(scope, defaultMode)
  )

  useEffect(() => {
    if (!enabled) return
    const root = document.documentElement
    root.dataset.themeScope = scope
    root.dataset.theme = theme
    try {
      window.localStorage.setItem(storageKey(scope), theme)
    } catch {
      // Ignore storage access errors
    }
  }, [scope, theme, enabled])

  const setTheme = useCallback((next: ThemeMode) => {
    setThemeState(next)
  }, [])

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => (prev === 'dark' ? 'light' : 'dark'))
  }, [])

  return { theme, setTheme, toggleTheme }
}
