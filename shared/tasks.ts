// Tasks planned weekly. Shared by the browser app and the Worker.
// Weeks run Sunday to Saturday. A task with no week is in the backlog.

export type TaskStatus = 'open' | 'done' | 'dropped'
export type Outcome = 'done' | 'moved' | 'backlog' | 'dropped'

export interface Task {
  id: string
  household_id: string
  /** Set for a subtask. Subtasks live under their parent and are not planned on their own. */
  parent_id: string | null
  title: string
  notes: string | null
  owner_member_id: string | null
  status: TaskStatus
  /** Sunday 'YYYY-MM-DD' of the week the task is committed to, or null for the backlog. */
  week_start: string | null
  /** Optional day inside that week. */
  day: string | null
  sort_order: number
  completed_at: string | null
  completed_by: string | null
  created_at: string
  created_by: string | null
  updated_at: string
}

export interface Commitment {
  task_id: string
  week_start: string
  committed_at: string
  /** 1 when the task was committed by the end of its week's Sunday (planned); 0 when added later in the week. */
  planned: number
  outcome: Outcome | null
  decided_at: string | null
  decided_by: string | null
}

export interface TaskList {
  tasks: Task[]
  commitments: Commitment[]
}

export interface NewTask {
  id: string
  title: string
  parent_id?: string | null
  notes?: string | null
  owner_member_id?: string | null
  week_start?: string | null
  day?: string | null
}

export interface TaskEdit {
  id: string
  title: string
  notes: string | null
  owner_member_id: string | null
}

export interface TaskPlan {
  id: string
  week_start: string | null
  day: string | null
  /** True when this reverses the move just made, so that move leaves no history row behind. */
  undo?: boolean
}

const datePattern = /^\d{4}-\d{2}-\d{2}$/

function utcDate(date: string) {
  if (!datePattern.test(date)) return null
  const value = new Date(`${date}T00:00:00Z`)
  return Number.isNaN(value.getTime()) || value.toISOString().slice(0, 10) !== date ? null : value
}

export const isDate = (value: unknown): value is string => typeof value === 'string' && utcDate(value) !== null

export function addDays(date: string, days: number) {
  const value = utcDate(date)
  if (!value) throw new Error(`Invalid date ${date}`)
  value.setUTCDate(value.getUTCDate() + days)
  return value.toISOString().slice(0, 10)
}

/** The Sunday that starts the week containing `date`. */
export function sundayOf(date: string) {
  const value = utcDate(date)
  if (!value) throw new Error(`Invalid date ${date}`)
  return addDays(date, -value.getUTCDay())
}

export const isSunday = (date: unknown) => isDate(date) && sundayOf(date) === date

/** True if `day` falls inside the week starting `weekStart`. */
export const inWeek = (day: string, weekStart: string) => day >= weekStart && day <= addDays(weekStart, 6)

export interface WeekSummary {
  planned: number
  plannedDone: number
  added: number
  addedDone: number
}

/**
 * Planned work is what was committed to the week by the end of its Sunday; added work came in later in the week.
 * Each task counts once, and subtasks are not counted, so parent and child work is never double-counted.
 */
export function summarizeWeek(commitments: Commitment[], weekStart: string): WeekSummary {
  const summary: WeekSummary = { planned: 0, plannedDone: 0, added: 0, addedDone: 0 }
  for (const c of commitments) {
    if (c.week_start !== weekStart) continue
    if (c.outcome === 'moved' || c.outcome === 'backlog' || c.outcome === 'dropped') {
      // Left the week before it was done. Still part of the plan, so it counts against planned work.
      if (c.planned) summary.planned += 1
      continue
    }
    if (c.planned) {
      summary.planned += 1
      if (c.outcome === 'done') summary.plannedDone += 1
    } else {
      summary.added += 1
      if (c.outcome === 'done') summary.addedDone += 1
    }
  }
  return summary
}
