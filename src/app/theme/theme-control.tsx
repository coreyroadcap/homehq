import { useEffect, useSyncExternalStore } from 'react'
import { isThemePreference, readThemePreference, setThemePreference, subscribeThemePreference } from './theme-preference'

function useTheme() {
  return useSyncExternalStore(subscribeThemePreference, readThemePreference) ?? 'system'
}

/** Keeps the page's light or dark class in step with the saved preference. Renders nothing. */
export function ThemeApplier() {
  const theme = useTheme()

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    function applyTheme() {
      const dark = theme === 'dark' || (theme === 'system' && media.matches)
      document.documentElement.classList.toggle('dark', dark)
    }

    applyTheme()
    if (theme === 'system') {
      media.addEventListener('change', applyTheme)
      return () => media.removeEventListener('change', applyTheme)
    }
  }, [theme])

  return null
}

export function ThemeControl() {
  const theme = useTheme()
  return (
    <label className="field">
      Theme
      <select
        className="control"
        value={theme}
        onChange={(event) => {
          const preference = event.currentTarget.value
          if (isThemePreference(preference)) setThemePreference(preference)
        }}
      >
        <option value="system">Match this device</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>
    </label>
  )
}
