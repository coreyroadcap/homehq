// Pages a person can put on the phone's bottom tab bar. Everything not on their bar is listed under More.

export const pages = [
  { key: 'home', to: '/', label: 'Home', description: 'Upcoming events and today’s tasks' },
  { key: 'calendar', to: '/calendar', label: 'Calendar', description: 'Family events by month or as a list' },
  { key: 'todo', to: '/todo', label: 'To-do', description: 'This week’s plan, projects and upkeep' },
  { key: 'weather', to: '/weather', label: 'Weather', description: 'Today in detail and the 7-day forecast' },
  { key: 'settings', to: '/settings', label: 'Settings', description: 'Your profile, the household and this device' },
  { key: 'questionnaire', to: '/questionnaire', label: 'Questionnaire', description: 'Vote on planned features' },
] as const

export type PageKey = (typeof pages)[number]['key']
export type Page = (typeof pages)[number]

/** The bar holds this many chosen tabs, plus More. */
export const tabCount = 4
export const defaultTabs: PageKey[] = ['home', 'calendar', 'todo', 'weather']

const keys = new Set<string>(pages.map(({ key }) => key))

/** Returns the choice when it is exactly four different known pages, otherwise null. */
export function validTabs(value: unknown): PageKey[] | null {
  if (!Array.isArray(value) || value.length !== tabCount) return null
  if (!value.every((key) => typeof key === 'string' && keys.has(key))) return null
  if (new Set(value).size !== tabCount) return null
  return value as PageKey[]
}

/** Tasks, Projects and Maintenance became the three views of To-do (Dec 2026). */
const mergedIntoTodo = new Set(['tasks', 'projects', 'maintenance'])

/**
 * Reads a stored tab bar ('home,calendar,todo,weather'). Bars saved before To-do existed keep their order with
 * To-do where the first of Tasks/Projects/Maintenance was, and freed slots fill from the default bar.
 * Anything else that doesn't parse falls back to the default.
 */
export function parseTabs(stored: string | null | undefined): PageKey[] {
  if (!stored) return defaultTabs
  const keys = [...new Set(stored.split(',').map((key) => (mergedIntoTodo.has(key) ? 'todo' : key)))]
  if (keys.length < tabCount && keys.every((key) => pages.some((page) => page.key === key))) {
    for (const key of [...defaultTabs, ...pages.map((page) => page.key)]) {
      if (keys.length === tabCount) break
      if (!keys.includes(key)) keys.push(key)
    }
  }
  return validTabs(keys) || defaultTabs
}

export function pageFor(key: PageKey): Page {
  return pages.find((page) => page.key === key)!
}

/** The page a path belongs to, so /calendar/anything still counts as Calendar. */
export function pageForPath(path: string): Page | undefined {
  if (path === '/') return pages[0]
  return pages.find(({ to }) => to !== '/' && (path === to || path.startsWith(`${to}/`)))
}
