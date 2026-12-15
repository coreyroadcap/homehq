import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiGet, apiRpc } from '@/lib/api'
import { dateInTimeZone } from '@/lib/local-date'
import { dateLabel } from '@/features/calendar/calendar'
import { addDays, sundayOf, type NewTask, type Task, type TaskEdit, type TaskList, type TaskPlan } from '@shared/tasks'

export const tasksKey = (householdId: string) => ['tasks', householdId] as const

export function useTasks(householdId: string) {
  return useQuery({
    queryKey: tasksKey(householdId),
    queryFn: () => apiGet<TaskList>(`households/${encodeURIComponent(householdId)}/tasks`),
  })
}

/** Today's date in the household's time zone, updated each minute. */
export function useToday(timeZone: string) {
  const [today, setToday] = useState(() => dateInTimeZone(new Date(), timeZone))
  useEffect(() => {
    const timer = window.setInterval(() => setToday(dateInTimeZone(new Date(), timeZone)), 60_000)
    return () => window.clearInterval(timer)
  }, [timeZone])
  return today
}

export type TaskAction =
  | { kind: 'create'; task: NewTask }
  | { kind: 'edit'; task: TaskEdit }
  | { kind: 'plan'; plan: TaskPlan }
  | { kind: 'reorder'; ids: string[] }
  | { kind: 'done'; id: string; done: boolean }
  | { kind: 'drop'; id: string; dropped: boolean }
  | { kind: 'delete'; id: string }

function send(householdId: string, action: TaskAction) {
  const p_household_id = householdId
  switch (action.kind) {
    case 'create': return apiRpc('create_task', { p_household_id, p_task: action.task })
    case 'edit': return apiRpc('edit_task', { p_household_id, p_task: action.task })
    case 'plan': return apiRpc('plan_task', { p_household_id, p_plan: action.plan })
    case 'reorder': return apiRpc('reorder_tasks', { p_household_id, p_ids: action.ids })
    case 'done': return apiRpc('set_task_done', { p_household_id, p_task_id: action.id, p_done: action.done })
    case 'drop': return apiRpc('set_task_dropped', { p_household_id, p_task_id: action.id, p_dropped: action.dropped })
    case 'delete': return apiRpc('delete_task', { p_household_id, p_task_id: action.id })
  }
}

/** Shows the change right away, then reloads the list from the server so history and order stay exact. */
function applyLocally(list: TaskList, action: TaskAction): TaskList {
  const patch = (id: string, change: Partial<Task>) =>
    ({ ...list, tasks: list.tasks.map((t) => (t.id === id ? { ...t, ...change } : t)) })
  const now = new Date().toISOString()
  switch (action.kind) {
    case 'create': return {
      ...list,
      tasks: [...list.tasks, {
        household_id: '', parent_id: null, project_id: null, due_date: null, notes: null, owner_member_id: null, week_start: null, day: null,
        status: 'open', sort_order: Number.MAX_SAFE_INTEGER, completed_at: null, completed_by: null,
        created_at: now, created_by: null, updated_at: now, ...action.task,
      } as Task],
    }
    case 'edit': return patch(action.task.id, Object.fromEntries(Object.entries(action.task).filter(([, v]) => v !== undefined)))
    case 'plan': return patch(action.plan.id, { week_start: action.plan.week_start, day: action.plan.day, sort_order: Number.MAX_SAFE_INTEGER })
    case 'reorder': {
      const position = new Map(action.ids.map((id, index) => [id, index]))
      return { ...list, tasks: list.tasks.map((t) => (position.has(t.id) ? { ...t, sort_order: position.get(t.id)! } : t)) }
    }
    case 'done': return patch(action.id, action.done
      ? { status: 'done', completed_at: now } : { status: 'open', completed_at: null, completed_by: null })
    case 'drop': return patch(action.id, { status: action.dropped ? 'dropped' : 'open' })
    case 'delete': return { ...list, tasks: list.tasks.filter((t) => t.id !== action.id && t.parent_id !== action.id) }
  }
}

export function useTaskAction(householdId: string) {
  const client = useQueryClient()
  const key = tasksKey(householdId)
  return useMutation({
    mutationFn: (action: TaskAction) => send(householdId, action),
    onMutate: async (action) => {
      await client.cancelQueries({ queryKey: key })
      const previous = client.getQueryData<TaskList>(key)
      if (previous) client.setQueryData<TaskList>(key, applyLocally(previous, action))
      return { previous }
    },
    onError: (_error, _action, context) => {
      if (context?.previous) client.setQueryData(key, context.previous)
    },
    onSettled: () => client.invalidateQueries({ queryKey: key }),
  })
}

const bySortOrder = (a: Task, b: Task) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at)
/** Open tasks first in their saved order, then finished ones. */
const byListOrder = (a: Task, b: Task) => Number(a.status === 'done') - Number(b.status === 'done') || bySortOrder(a, b)

export interface TaskBoard {
  byId: Map<string, Task>
  subtasks: (id: string) => Task[]
  backlog: Task[]
  dropped: Task[]
  /** Open tasks left in a week that has ended. Each needs a decision: this week, backlog or drop. */
  needsDecision: Task[]
  week: (weekStart: string) => { anyDay: Task[]; days: Map<string, Task[]> }
}

export function buildBoard(tasks: Task[], today: string): TaskBoard {
  const currentWeek = sundayOf(today)
  const top = tasks.filter((t) => !t.parent_id)
  const children = new Map<string, Task[]>()
  for (const t of tasks) if (t.parent_id) children.set(t.parent_id, [...(children.get(t.parent_id) ?? []), t])
  return {
    byId: new Map(tasks.map((t) => [t.id, t])),
    subtasks: (id) => (children.get(id) ?? []).filter((t) => t.status !== 'dropped').sort(bySortOrder),
    backlog: top.filter((t) => !t.week_start && t.status !== 'dropped').sort(byListOrder),
    dropped: top.filter((t) => t.status === 'dropped').sort((a, b) => b.updated_at.localeCompare(a.updated_at)),
    needsDecision: top.filter((t) => t.status === 'open' && t.week_start && t.week_start < currentWeek)
      .sort((a, b) => a.week_start!.localeCompare(b.week_start!) || bySortOrder(a, b)),
    week: (weekStart) => {
      const inWeek = top.filter((t) => t.week_start === weekStart && t.status !== 'dropped')
      const days = new Map<string, Task[]>()
      for (const t of inWeek) if (t.day) days.set(t.day, [...(days.get(t.day) ?? []), t])
      for (const list of days.values()) list.sort(byListOrder)
      return { anyDay: inWeek.filter((t) => !t.day).sort(byListOrder), days }
    },
  }
}

/** Moves `id` to sit at `index` in `ids`. */
export function moveTo(ids: string[], id: string, index: number) {
  const rest = ids.filter((x) => x !== id)
  rest.splice(Math.max(0, Math.min(index, rest.length)), 0, id)
  return rest
}

export function dueLabel(due: string, today: string) {
  if (due < today) return `Overdue · ${dateLabel(due, { month: 'short', day: 'numeric' })}`
  if (due === today) return 'Due today'
  if (due === addDays(today, 1)) return 'Due tomorrow'
  return `Due ${dateLabel(due, due.slice(0, 4) === today.slice(0, 4)
    ? { weekday: 'short', month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' })}`
}

export function relativeWeek(weekStart: string, today: string) {
  const current = sundayOf(today)
  if (weekStart === current) return 'This week'
  if (weekStart === addDays(current, 7)) return 'Next week'
  if (weekStart === addDays(current, -7)) return 'Last week'
  return null
}

/** Turns a task with steps into a house project (its steps become the project's tasks). */
export function usePromoteTask(householdId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (taskId: string) => apiRpc('promote_task_to_project',
      { p_household_id: householdId, p_task_id: taskId, p_project_id: crypto.randomUUID() }),
    onSettled: () => Promise.all([
      client.invalidateQueries({ queryKey: tasksKey(householdId) }),
      client.invalidateQueries({ queryKey: ['projects', householdId] }),
    ]),
  })
}
