import { useEffect, useState } from 'react'
import { isThemePreference, readThemePreference, saveThemePreference } from './theme-preference'

export function ThemeControl({ timeZone }: { timeZone?: string }) {
  const [preference, setPreference] = useState(readThemePreference)
  const theme = preference ?? (timeZone ? 'automatic' : 'system')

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

  return (
    <label className="flex items-center gap-2 text-sm">
      Theme
      <select
        className="min-h-11 rounded-md border border-input bg-background px-2.5 text-foreground"
        value={theme}
        onChange={(event) => {
          const preference = event.currentTarget.value
          if (isThemePreference(preference)) {
            setPreference(preference)
            saveThemePreference(preference)
          }
        }}
      >
        {(timeZone || theme === 'automatic') && <option value="automatic">Automatic</option>}
        <option value="system">System</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>
    </label>
  )
}
