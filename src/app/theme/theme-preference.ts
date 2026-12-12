const themeStorageKey = 'homehq-theme'

type ThemePreference = 'automatic' | 'system' | 'light' | 'dark'

export function isThemePreference(value: unknown): value is ThemePreference {
  return value === 'automatic' || value === 'system' || value === 'light' || value === 'dark'
}

export function readThemePreference(): ThemePreference | null {
  try {
    const value = window.localStorage.getItem(themeStorageKey)
    return isThemePreference(value) ? value : null
  } catch {
    return null
  }
}

export function saveThemePreference(preference: ThemePreference) {
  try {
    window.localStorage.setItem(themeStorageKey, preference)
  } catch {
    // The current page can still honor the preference.
  }
}

// Lets the shell (which applies the theme) and the Settings control share one preference.
const listeners = new Set<() => void>()

export function subscribeThemePreference(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function setThemePreference(preference: ThemePreference) {
  saveThemePreference(preference)
  for (const listener of listeners) listener()
}
