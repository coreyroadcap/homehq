// Pages a person can put on the phone's bottom tab bar. Everything not on their bar is listed under More.

export const pages = [
  { key: 'home', to: '/', label: 'Home', description: 'Upcoming events and today’s tasks' },
  { key: 'calendar', to: '/calendar', label: 'Calendar', description: 'Family events by month or as a list' },
  { key: 'tasks', to: '/tasks', label: 'Tasks', description: 'This week’s plan and the backlog' },
  { key: 'weather', to: '/weather', label: 'Weather', description: 'Today in detail and the 7-day forecast' },
  { key: 'projects', to: '/projects', label: 'Projects', description: 'House projects and what they depend on' },
  { key: 'maintenance', to: '/maintenance', label: 'Maintenance', description: 'Recurring upkeep and cleaning routines' },
  { key: 'settings', to: '/settings', label: 'Settings', description: 'Your profile, the household and this device' },
  { key: 'questionnaire', to: '/questionnaire', label: 'Questionnaire', description: 'Vote on planned features' },
] as const

export type PageKey = (typeof pages)[number]['key']
export type Page = (typeof pages)[number]

/** The bar holds this many chosen tabs, plus More. */
export const tabCount = 4
export const defaultTabs: PageKey[] = ['home', 'calendar', 'tasks', 'weather']

const keys = new Set<string>(pages.map(({ key }) => key))

/** Returns the choice when it is exactly four different known pages, otherwise null. */
export function validTabs(value: unknown): PageKey[] | null {
  if (!Array.isArray(value) || value.length !== tabCount) return null
  if (!value.every((key) => typeof key === 'string' && keys.has(key))) return null
  if (new Set(value).size !== tabCount) return null
  return value as PageKey[]
}

/** Reads a stored tab bar ('home,calendar,tasks,weather'). Missing or outdated values fall back to the default. */
export function parseTabs(stored: string | null | undefined): PageKey[] {
  return (stored && validTabs(stored.split(','))) || defaultTabs
}

export function pageFor(key: PageKey): Page {
  return pages.find((page) => page.key === key)!
}

/** The page a path belongs to, so /calendar/anything still counts as Calendar. */
export function pageForPath(path: string): Page | undefined {
  if (path === '/') return pages[0]
  return pages.find(({ to }) => to !== '/' && (path === to || path.startsWith(`${to}/`)))
}
