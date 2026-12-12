import { useEffect, useSyncExternalStore } from 'react'
import { isThemePreference, readThemePreference, setThemePreference, subscribeThemePreference } from './theme-preference'

function useTheme(timeZone?: string) {
  const preference = useSyncExternalStore(subscribeThemePreference, readThemePreference)
  return preference ?? (timeZone ? 'automatic' : 'system')
}

/** Keeps the page's light or dark class in step with the saved preference. Renders nothing. */
export function ThemeApplier({ timeZone }: { timeZone?: string }) {
  const theme = useTheme(timeZone)

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    function applyTheme() {
      let dark = theme === 'dark' || (theme === 'system' && media.matches)
      if (theme === 'automatic') {
        const hour = Number(new Intl.DateTimeFormat('en', { timeZone, hour: 'numeric', hourCycle: 'h23' }).format(new Date()))
        dark = hour < 7 || hour >= 19
      }
      document.documentElement.classList.toggle('dark', dark)
    }

    applyTheme()
    if (theme === 'system') {
      media.addEventListener('change', applyTheme)
      return () => media.removeEventListener('change', applyTheme)
    }
    if (theme === 'automatic') {
      const timer = window.setInterval(applyTheme, 15_000)
      return () => window.clearInterval(timer)
    }
  }, [theme, timeZone])

  return null
}

export function ThemeControl({ timeZone }: { timeZone?: string }) {
  const theme = useTheme(timeZone)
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
        {(timeZone || theme === 'automatic') && <option value="automatic">Automatic (day / night)</option>}
        <option value="system">Match this device</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>
    </label>
  )
}
