// House projects: bigger one-off jobs on the house, with priority, status, a target date or season, and ordering.

export const priorities = [
  { value: 'must', label: 'Must do' },
  { value: 'optional', label: 'Optional' },
  { value: 'dream', label: 'Pie in the sky' },
] as const
export type Priority = (typeof priorities)[number]['value']

export const statuses = [
  { value: 'not_started', label: 'Not started' },
  { value: 'scheduled', label: 'Scheduled' },
  { value: 'in_progress', label: 'In progress' },
  { value: 'on_hold', label: 'On hold' },
  { value: 'done', label: 'Done' },
] as const
export type Status = (typeof statuses)[number]['value']

export const seasons = [
  { value: 'spring', label: 'Spring', month: 3 },
  { value: 'summer', label: 'Summer', month: 6 },
  { value: 'fall', label: 'Fall', month: 9 },
  { value: 'winter', label: 'Winter', month: 12 },
] as const
export type Season = (typeof seasons)[number]['value']

export interface HouseProject {
  id: string
  household_id: string
  title: string
  priority: Priority
  status: Status
  /** 'YYYY-MM-DD' or 'YYYY-spring' etc. Winter YYYY runs December YYYY to February YYYY+1. */
  target: string | null
  notes: string | null
  completed_at: string | null
  created_at: string
  updated_at: string
  updated_by: string | null
  /** Projects that should be done before this one. */
  depends_on: string[]
}

export interface ProjectInput {
  id: string
  title: string
  priority: Priority
  status: Status
  target: string | null
  notes: string | null
  depends_on: string[]
}

export const isPriority = (v: unknown): v is Priority => priorities.some((p) => p.value === v)
export const isStatus = (v: unknown): v is Status => statuses.some((s) => s.value === v)

export type Target = { kind: 'date'; date: string } | { kind: 'season'; year: number; season: Season }

export function parseTarget(value: string | null | undefined): Target | null {
  if (!value) return null
  const date = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (date) {
    const [y, m, d] = [Number(date[1]), Number(date[2]), Number(date[3])]
    const check = new Date(Date.UTC(y, m - 1, d))
    if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) return null
    return { kind: 'date', date: value }
  }
  const season = /^(\d{4})-(spring|summer|fall|winter)$/.exec(value)
  if (season) return { kind: 'season', year: Number(season[1]), season: season[2] as Season }
  return null
}

/** The season a target falls in. January and February belong to the previous year's winter. */
export function targetSeason(target: Target): { year: number; season: Season } {
  if (target.kind === 'season') return { year: target.year, season: target.season }
  const year = Number(target.date.slice(0, 4))
  const month = Number(target.date.slice(5, 7))
  if (month <= 2) return { year: year - 1, season: 'winter' }
  if (month === 12) return { year, season: 'winter' }
  return { year, season: month <= 5 ? 'spring' : month <= 8 ? 'summer' : 'fall' }
}

export function seasonLabel({ year, season }: { year: number; season: Season }) {
  const name = seasons.find((s) => s.value === season)!.label
  return season === 'winter' ? `${name} ${year}–${String(year + 1).slice(2)}` : `${name} ${year}`
}

/** Sorts targets in time order: a season sorts at its first month, ahead of dates inside it. */
export function targetSortKey(value: string | null) {
  const target = parseTarget(value)
  if (!target) return '9999'
  if (target.kind === 'date') return `${target.date}~`
  const month = seasons.find((s) => s.value === target.season)!.month
  return `${target.year}-${String(month).padStart(2, '0')}-00`
}

export function targetLabel(value: string | null) {
  const target = parseTarget(value)
  if (!target) return null
  if (target.kind === 'season') return seasonLabel(target)
  const [y, m, d] = target.date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
  })
}

/** Ids of every project that `id` depends on, directly or through others. */
export function prerequisitesOf(id: string, dependsOn: Map<string, string[]>) {
  const seen = new Set<string>()
  const stack = [...(dependsOn.get(id) ?? [])]
  while (stack.length) {
    const next = stack.pop()!
    if (seen.has(next)) continue
    seen.add(next)
    stack.push(...(dependsOn.get(next) ?? []))
  }
  return seen
}

/** True if making `id` depend on `candidate` would create a loop. */
export function wouldCreateCycle(id: string, candidate: string, dependsOn: Map<string, string[]>) {
  return candidate === id || prerequisitesOf(candidate, dependsOn).has(id)
}
