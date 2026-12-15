import { useEffect, useId, useMemo, useState, type ComponentProps, type FormEvent, type ReactNode } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { Button } from '@/components/ui/button'
import { ErrorMessage, Loading } from '@/components/ui/async-state'
import { cn } from '@/lib/utils'
import { formatDateTime } from '@/lib/time-format'
import { dateLabel } from '@/features/calendar/calendar'
import { useMembers, type Household, type Member } from '@/features/household/household'
import { nameFromEmail } from '@/features/questionnaire/questionnaire'
import { addDays, isDate, isSunday, summarizeWeek, sundayOf, type Commitment, type Task, type TaskPlan } from '@shared/tasks'
import type { HouseProject } from '@shared/projects'
import { useProjects } from '@/features/projects/projects'
import { buildBoard, dueLabel, relativeWeek, usePromoteTask, useTaskAction, useTasks, useToday, type TaskAction, type TaskBoard } from './tasks'
import { SortableList } from './sortable-list'
import { MaintenanceDue } from '@/features/maintenance/maintenance-due'

function Secondary({ className, ...props }: ComponentProps<'button'>) {
  return <button type="button" className={cn('secondary', className)} {...props} />
}

interface Undo { label: string; action: TaskAction }

/** Everything a task row needs, passed down once instead of through every component. */
export interface Ctx {
  board: TaskBoard
  adults: Member[]
  projects: HouseProject[]
  /** Set when the list is one project's tasks: rows then show where each task is planned instead of its project. */
  inProject?: boolean
  today: string
  run: (action: TaskAction, undo?: Undo) => void
  open: string | null
  setOpen: (id: string | null) => void
}

const weekLabel = (weekStart: string) => {
  const end = addDays(weekStart, 6)
  const sameMonth = weekStart.slice(5, 7) === end.slice(5, 7)
  return `${dateLabel(weekStart, { month: 'short', day: 'numeric' })} – ${dateLabel(end, sameMonth ? { day: 'numeric' } : { month: 'short', day: 'numeric' })}`
}

/** This week's plan: tasks picked for the week (or a day of it) plus upkeep that comes due. */
export function WeekPlanner({ household }: { household: Household }) {
  const query = useTasks(household.id)
  const members = useMembers(household.id)
  const projects = useProjects(household.id)
  const action = useTaskAction(household.id)
  const today = useToday(household.time_zone)
  const [params, setParams] = useSearchParams()
  const [open, setOpen] = useState<string | null>(null)
  const [undo, setUndo] = useState<Undo | null>(null)

  // The undo bar steps aside after a few seconds so it doesn't cover the list.
  useEffect(() => {
    if (!undo) return
    const timer = window.setTimeout(() => setUndo(null), 8000)
    return () => window.clearTimeout(timer)
  }, [undo])

  const thisWeek = sundayOf(today)
  const weekParam = params.get('week')
  const week = weekParam && isSunday(weekParam) ? weekParam : thisWeek
  const dayParam = params.get('day')
  const day = dayParam && isDate(dayParam) ? dayParam : null

  const board = useMemo(() => buildBoard(query.data?.tasks ?? [], today), [query.data, today])
  const adults = (members.data ?? []).filter((m) => m.active && m.member_type === 'adult')

  if (query.isPending) return <Loading>Loading tasks…</Loading>
  if (query.error) return <ErrorMessage message={`Tasks could not be loaded. ${query.error.message}`} retry={() => void query.refetch()} />

  const run = (next: TaskAction, nextUndo?: Undo) => {
    action.mutate(next)
    setUndo(nextUndo ?? null)
  }
  const ctx: Ctx = { board, adults, projects: projects.data ?? [], today, run, open, setOpen }

  const go = (next: Record<string, string | null>) => {
    const merged = new URLSearchParams(params)
    for (const [k, v] of Object.entries(next)) if (v === null) merged.delete(k); else merged.set(k, v)
    if (merged.get('week') === thisWeek) merged.delete('week')
    setParams(merged, { replace: true })
    setOpen(null)
  }

  return (
    <div className="space-y-5">
      {day && day >= week && day <= addDays(week, 6) ? <DayView ctx={ctx} week={week} day={day} go={go} />
        : <WeekView ctx={ctx} householdId={household.id} week={week} thisWeek={thisWeek} commitments={query.data.commitments} go={go} />}

      {action.error && <p role="alert" className="rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-900 dark:border-red-800 dark:bg-red-950 dark:text-red-100">
        Not saved. {action.error.message}
      </p>}

      {undo && (
        <div role="status" className="fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-30 mx-auto flex w-[min(28rem,calc(100%-2rem))] items-center gap-3 rounded-xl bg-foreground px-4 py-2 text-background shadow-lg sm:bottom-6">
          <span className="flex-1 text-sm">{undo.label}</span>
          <button type="button" className="min-h-11 px-2 text-sm font-semibold underline"
            onClick={() => { action.mutate(undo.action); setUndo(null) }}>Undo</button>
          <button type="button" aria-label="Dismiss" className="min-h-11 px-2 text-lg" onClick={() => setUndo(null)}>×</button>
        </div>
      )}
    </div>
  )
}

function QuickAdd({ placeholder, onAdd }: { placeholder: string; onAdd: (title: string) => void }) {
  const [title, setTitle] = useState('')
  const id = useId()
  function submit(event: FormEvent) {
    event.preventDefault()
    if (!title.trim()) return
    onAdd(title.trim())
    setTitle('')
  }
  return (
    <form onSubmit={submit} className="flex gap-2">
      <label htmlFor={id} className="sr-only">{placeholder}</label>
      <input id={id} value={title} maxLength={200} placeholder={placeholder} enterKeyHint="done" autoComplete="off"
        onChange={(e) => setTitle(e.target.value)} className="control flex-1" />
      <Button type="submit" disabled={!title.trim()}>Add</Button>
    </form>
  )
}

const newTask = (title: string, plan: Pick<TaskPlan, 'week_start' | 'day'>): TaskAction =>
  ({ kind: 'create', task: { id: crypto.randomUUID(), title, ...plan } })

function WeekView({ ctx, householdId, week, thisWeek, commitments, go }: {
  ctx: Ctx; householdId: string; week: string; thisWeek: string; commitments: Commitment[]
  go: (next: Record<string, string | null>) => void
}) {
  const { anyDay, days } = ctx.board.week(week)
  const summary = summarizeWeek(commitments, week)
  const relative = relativeWeek(week, ctx.today)
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2">
        <Secondary className="w-11 px-0" aria-label="Previous week" onClick={() => go({ week: addDays(week, -7), day: null })}>‹</Secondary>
        <div className="flex-1 text-center">
          <h2 className="text-lg font-semibold">{relative ?? `Week of ${dateLabel(week, { month: 'short', day: 'numeric' })}`}</h2>
          <p className="text-sm text-muted-foreground">{weekLabel(week)}</p>
        </div>
        <Secondary className="w-11 px-0" aria-label="Next week" onClick={() => go({ week: addDays(week, 7), day: null })}>›</Secondary>
      </div>
      {week !== thisWeek && (
        <button type="button" className="min-h-11 text-sm font-medium text-primary underline-offset-4 hover:underline" onClick={() => go({ week: null, day: null })}>
          Back to this week
        </button>
      )}

      {week === thisWeek && ctx.board.needsDecision.length > 0 && <DecisionPanel ctx={ctx} thisWeek={thisWeek} />}

      <QuickAdd placeholder={`Add to ${relative?.toLowerCase() ?? 'this week'}`}
        onAdd={(title) => ctx.run(newTask(title, { week_start: week, day: null }))} />

      {(summary.planned > 0 || summary.added > 0) && (
        <p className="text-sm text-muted-foreground">
          {[summary.planned > 0 && `Planned: ${summary.plannedDone} of ${summary.planned} done`,
            summary.added > 0 && `Added during the week: ${summary.addedDone} of ${summary.added} done`].filter(Boolean).join(' · ')}
        </p>
      )}

      <MaintenanceDue householdId={householdId} today={ctx.today} week={week} variant="section" />

      <section aria-labelledby="any-day" className="space-y-2">
        <h3 id="any-day" className="font-semibold">Any day <span className="text-sm font-normal text-muted-foreground">{anyDay.length || ''}</span></h3>
        {anyDay.length ? <TaskList ctx={ctx} tasks={anyDay} /> : <p className="text-sm text-muted-foreground">Nothing yet. Add tasks above, or plan a day to pick from your projects.</p>}
      </section>

      <div className="space-y-3">
      {Array.from({ length: 7 }, (_, i) => addDays(week, i)).map((d) => {
        const list = days.get(d) ?? []
        const isToday = d === ctx.today
        return (
          <section key={d} aria-labelledby={`day-${d}`} className={cn('space-y-2 rounded-xl', isToday && 'border border-ring p-3')}>
            <div className="flex items-center justify-between gap-2">
              <h3 id={`day-${d}`} className="font-semibold">
                {dateLabel(d, { weekday: 'long', month: 'short', day: 'numeric' })}
                {isToday && <span className="ml-2 text-sm font-normal text-primary">Today</span>}
                {!list.length && <span className="ml-2 text-sm font-normal text-muted-foreground">Nothing planned</span>}
              </h3>
              <Secondary className="min-h-9 px-3 text-xs" onClick={() => go({ day: d })}>
                Plan day<span className="sr-only"> {dateLabel(d, { weekday: 'long' })}</span>
              </Secondary>
            </div>
            {list.length > 0 && <TaskList ctx={ctx} tasks={list} />}
          </section>
        )
      })}
      </div>
    </div>
  )
}

function DecisionPanel({ ctx, thisWeek }: { ctx: Ctx; thisWeek: string }) {
  const tasks = ctx.board.needsDecision
  const plan = (task: Task, week_start: string | null): TaskAction => ({ kind: 'plan', plan: { id: task.id, week_start, day: null } })
  return (
    <section aria-labelledby="needs-decision" className="space-y-3 rounded-xl border border-amber-400 bg-amber-50 p-4 text-amber-950 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-50">
      <div>
        <h3 id="needs-decision" className="font-semibold">Unfinished from earlier weeks</h3>
        <p className="text-sm">Nothing moves on its own. Decide where each one goes; its history is kept either way.</p>
      </div>
      <ul className="space-y-2">
        {tasks.map((task) => (
          <li key={task.id} className="rounded-lg bg-card p-3 text-card-foreground">
            <p className="font-medium">{task.title}</p>
            <p className="text-xs text-muted-foreground">From the week of {dateLabel(task.week_start!, { month: 'short', day: 'numeric' })}</p>
            <div className="mt-2 grid grid-cols-3 gap-2">
              <Button className="min-h-10 px-2 text-xs" onClick={() => ctx.run(plan(task, thisWeek))}>This week</Button>
              <Secondary className="min-h-10 px-2 text-xs" onClick={() => ctx.run(plan(task, null))}>Later</Secondary>
              <Secondary className="min-h-10 px-2 text-xs" onClick={() => ctx.run({ kind: 'drop', id: task.id, dropped: true },
                { label: `Dropped “${task.title}”`, action: { kind: 'drop', id: task.id, dropped: false } })}>Drop</Secondary>
            </div>
          </li>
        ))}
      </ul>
      {tasks.length > 1 && (
        <div className="flex flex-wrap gap-2">
          <Button className="min-h-10 text-xs" onClick={() => tasks.forEach((t) => ctx.run(plan(t, thisWeek)))}>All to this week</Button>
          <Secondary className="min-h-10 text-xs" onClick={() => tasks.forEach((t) => ctx.run(plan(t, null)))}>All to later</Secondary>
        </div>
      )}
    </section>
  )
}

function DayView({ ctx, week, day, go }: { ctx: Ctx; week: string; day: string; go: (next: Record<string, string | null>) => void }) {
  const { anyDay, days } = ctx.board.week(week)
  const list = days.get(day) ?? []
  const otherDays = [...days.entries()].filter(([d]) => d !== day).flatMap(([, tasks]) => tasks).filter((t) => t.status === 'open')
  const later = ctx.board.backlog.filter((t) => t.status === 'open')
  const [showLater, setShowLater] = useState(false)
  const pick = (task: Task) => ctx.run({ kind: 'plan', plan: { id: task.id, week_start: week, day } },
    { label: `Added “${task.title}” to ${dateLabel(day, { weekday: 'long' })}`, action: { kind: 'plan', plan: { id: task.id, week_start: task.week_start, day: task.day, undo: true } } })
  const step = (n: number) => {
    const next = addDays(day, n)
    go({ day: next, week: sundayOf(next) })
  }
  return (
    <div className="space-y-5">
      <button type="button" className="min-h-11 text-sm font-medium text-primary underline-offset-4 hover:underline" onClick={() => go({ day: null })}>
        ‹ Back to the week
      </button>
      <div className="flex items-center gap-2">
        <Secondary className="w-11 px-0" aria-label="Previous day" onClick={() => step(-1)}>‹</Secondary>
        <div className="flex-1 text-center">
          <h2 className="text-lg font-semibold">{dateLabel(day, { weekday: 'long', month: 'short', day: 'numeric' })}</h2>
          {day === ctx.today && <p className="text-sm text-primary">Today</p>}
        </div>
        <Secondary className="w-11 px-0" aria-label="Next day" onClick={() => step(1)}>›</Secondary>
      </div>

      <QuickAdd placeholder={`Add to ${dateLabel(day, { weekday: 'long' })}`} onAdd={(title) => ctx.run(newTask(title, { week_start: week, day }))} />

      <section aria-label="Planned for this day" className="space-y-2">
        {list.length ? <TaskList ctx={ctx} tasks={list} /> : <p className="text-sm text-muted-foreground">Nothing planned yet. Pick from the lists below.</p>}
        {list.filter((t) => t.status === 'open').length > 1 && <p className="text-xs text-muted-foreground">Drag the dotted handle to put tasks in order.</p>}
      </section>

      <PickList title="This week, any day" tasks={anyDay.filter((t) => t.status === 'open')} onPick={pick}
        empty="Every task this week already has a day." />
      {otherDays.length > 0 && <PickList title="Planned on other days" tasks={otherDays} onPick={pick} showDay />}
      <section className="space-y-2">
        <button type="button" aria-expanded={showLater} className="min-h-11 font-semibold" onClick={() => setShowLater(!showLater)}>
          {showLater ? '▾' : '▸'} Not planned yet <span className="text-sm font-normal text-muted-foreground">{later.length}</span>
        </button>
        {showLater && <PickList tasks={later} onPick={pick} empty="Nothing is waiting." projects={ctx.projects} />}
      </section>
    </div>
  )
}

function PickList({ title, tasks, onPick, empty, showDay, projects }: {
  title?: string; tasks: Task[]; onPick: (task: Task) => void; empty?: string; showDay?: boolean
  /** Shows which project each task belongs to. */
  projects?: HouseProject[]
}) {
  const content = tasks.length ? (
    <ul className="space-y-1">
      {tasks.map((task) => (
        <li key={task.id} className="flex items-center gap-2 rounded-lg border border-border bg-card px-3">
          <span className="flex-1 py-2">
            {task.title}
            {showDay && task.day && <span className="block text-xs text-muted-foreground">{dateLabel(task.day, { weekday: 'long' })}</span>}
            {projects && task.project_id && <span className="block text-xs text-muted-foreground">{projects.find((p) => p.id === task.project_id)?.title}</span>}
          </span>
          <Secondary className="min-h-10 px-3 text-xs" onClick={() => onPick(task)}>
            Add<span className="sr-only"> {task.title}</span>
          </Secondary>
        </li>
      ))}
    </ul>
  ) : empty ? <p className="text-sm text-muted-foreground">{empty}</p> : null
  if (!title) return content
  return <section className="space-y-2"><h3 className="font-semibold">{title}</h3>{content}</section>
}

/**
 * Tasks that belong to no project: under Projects, so everything not planned into a week lives in one place.
 * Planned ones stay listed (with their week) so a loose task never seems to vanish.
 */
export function LooseTasks({ ctx }: { ctx: Ctx }) {
  const [showDropped, setShowDropped] = useState(false)
  const thisWeek = sundayOf(ctx.today)
  const loose = [...ctx.board.byId.values()]
    .filter((t) => !t.parent_id && !t.project_id && t.status !== 'dropped')
    .sort((a, b) => Number(a.status === 'done') - Number(b.status === 'done') || Number(!!a.week_start) - Number(!!b.week_start)
      || a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at))
  const dropped = ctx.board.dropped
  return (
    <div className="space-y-2">
      {loose.length ? <TaskList ctx={ctx} tasks={loose} quickPlan={thisWeek} sortable={false} />
        : <p className="text-sm text-muted-foreground">Nothing here. Jot down one-off jobs as they come up, then pick them for a week.</p>}
      <QuickAdd placeholder="Add a one-off task" onAdd={(title) => ctx.run(newTask(title, { week_start: null, day: null }))} />
      {dropped.length > 0 && (
        <section className="space-y-2">
          <button type="button" aria-expanded={showDropped} className="min-h-11 text-sm font-medium text-primary" onClick={() => setShowDropped(!showDropped)}>
            {showDropped ? 'Hide dropped tasks' : `Show ${dropped.length} dropped ${dropped.length === 1 ? 'task' : 'tasks'}`}
          </button>
          {showDropped && (
            <ul className="space-y-1">
              {dropped.map((task) => (
                <li key={task.id} className="flex items-center gap-2 rounded-lg border border-border px-3 text-muted-foreground">
                  <span className="flex-1 py-2 line-through">{task.title}</span>
                  <Secondary className="min-h-10 px-3 text-xs" onClick={() => ctx.run({ kind: 'drop', id: task.id, dropped: false })}>
                    Bring back<span className="sr-only"> {task.title}</span>
                  </Secondary>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  )
}

export function TaskList({ ctx, tasks, quickPlan, sortable = true }: { ctx: Ctx; tasks: Task[]; quickPlan?: string; sortable?: boolean }) {
  return (
    <SortableList items={tasks} sortable={(t) => sortable && t.status === 'open'} label={(t) => t.title}
      onReorder={(ids) => ctx.run({ kind: 'reorder', ids })}
      render={(task, handle) => <TaskRow ctx={ctx} task={task} handle={handle} quickPlan={quickPlan} />} />
  )
}

function Check({ checked, label, onChange, small }: { checked: boolean; label: string; onChange: (v: boolean) => void; small?: boolean }) {
  return (
    <label className="flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} aria-label={label}
        className={cn('accent-primary', small ? 'size-5' : 'size-6')} />
    </label>
  )
}

function TaskRow({ ctx, task, handle, quickPlan }: { ctx: Ctx; task: Task; handle: ReactNode; quickPlan?: string }) {
  const subtasks = ctx.board.subtasks(task.id)
  const owner = ctx.adults.find((m) => m.id === task.owner_member_id)
  const expanded = ctx.open === task.id
  const done = task.status === 'done'
  const toggle = (value: boolean) => ctx.run({ kind: 'done', id: task.id, done: value },
    value ? { label: `Done: “${task.title}”`, action: { kind: 'done', id: task.id, done: false } } : undefined)
  const project = !ctx.inProject && task.project_id ? ctx.projects.find((p) => p.id === task.project_id) : null
  const where = !ctx.inProject || done ? null
    : task.week_start ? [relativeWeek(task.week_start, ctx.today) ?? `Week of ${dateLabel(task.week_start, { month: 'short', day: 'numeric' })}`,
      task.day && dateLabel(task.day, { weekday: 'short' })].filter(Boolean).join(', ')
      : 'Later'
  const overdue = !done && !!task.due_date && task.due_date < ctx.today
  const meta = [
    !done && task.due_date ? dueLabel(task.due_date, ctx.today) : null,
    where,
    project?.title,
    owner?.display_name,
    subtasks.length ? `${subtasks.filter((s) => s.status === 'done').length}/${subtasks.length} steps` : null,
    done && task.completed_by ? `Done by ${nameFromEmail(task.completed_by)}` : null,
  ].filter(Boolean)
  return (
    <article className={cn('rounded-xl border border-border bg-card text-card-foreground', expanded && 'ring-2 ring-primary/40')}>
      <div className="flex items-center gap-1 pr-2 pl-1">
        {handle ?? <span className="w-8 shrink-0" />}
        <Check checked={done} label={`${task.title} done`} onChange={toggle} />
        <button type="button" aria-expanded={expanded} onClick={() => ctx.setOpen(expanded ? null : task.id)} className="min-h-11 flex-1 py-2 text-left">
          <span className={cn('block font-medium', done && 'text-muted-foreground line-through')}>{task.title}</span>
          {meta.length > 0 && (
            <span className="block text-xs text-muted-foreground">
              {overdue && <span className="font-semibold text-red-700 dark:text-red-300">{meta.shift()}{meta.length ? ' · ' : ''}</span>}
              {meta.join(' · ')}
            </span>
          )}
        </button>
        {quickPlan && task.status === 'open' && !task.week_start && (
          <Secondary className="min-h-9 shrink-0 px-2 text-xs" onClick={() => ctx.run({ kind: 'plan', plan: { id: task.id, week_start: quickPlan, day: null } },
            { label: `Added “${task.title}” to this week`, action: { kind: 'plan', plan: { id: task.id, week_start: null, day: null, undo: true } } })}>
            This week<span className="sr-only">: {task.title}</span>
          </Secondary>
        )}
      </div>
      {expanded && <TaskDetail ctx={ctx} task={task} subtasks={subtasks} />}
    </article>
  )
}

function TaskDetail({ ctx, task, subtasks }: { ctx: Ctx; task: Task; subtasks: Task[] }) {
  const [title, setTitle] = useState(task.title)
  const [notes, setNotes] = useState(task.notes ?? '')
  const [owner, setOwner] = useState(task.owner_member_id ?? '')
  const [due, setDue] = useState(task.due_date ?? '')
  const [project, setProject] = useState(task.project_id ?? '')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const ids = { title: useId(), notes: useId(), owner: useId(), week: useId(), day: useId(), due: useId(), project: useId() }
  const dirty = title.trim() !== task.title || (notes.trim() || null) !== task.notes || (owner || null) !== task.owner_member_id
    || (due || null) !== task.due_date || (project || null) !== task.project_id
  const projectChoices = ctx.projects.filter((p) => p.status !== 'done' || p.id === task.project_id)
    .sort((a, b) => a.title.localeCompare(b.title))
  const thisWeek = sundayOf(ctx.today)
  const weeks = [null, thisWeek, addDays(thisWeek, 7), addDays(thisWeek, 14), addDays(thisWeek, 21)]
  if (task.week_start && !weeks.includes(task.week_start)) weeks.push(task.week_start)

  function save(event: FormEvent) {
    event.preventDefault()
    if (!title.trim()) return
    ctx.run({ kind: 'edit', task: {
      id: task.id, title: title.trim(), notes: notes.trim() || null, owner_member_id: owner || null,
      due_date: due || null, project_id: project || null,
    } })
  }
  const plan = (week_start: string | null, day: string | null) => ctx.run({ kind: 'plan', plan: { id: task.id, week_start, day } },
    { label: `Moved “${task.title}”`, action: { kind: 'plan', plan: { id: task.id, week_start: task.week_start, day: task.day, undo: true } } })

  return (
    <div className="space-y-4 border-t border-border p-3 sm:p-4">
      <form onSubmit={save} className="space-y-3">
        <div className="field">
          <label htmlFor={ids.title}>Task</label>
          <input id={ids.title} required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} className="control" />
        </div>
        <div className="field">
          <label htmlFor={ids.owner}>Owner</label>
          <select id={ids.owner} value={owner} onChange={(e) => setOwner(e.target.value)} className="control">
            <option value="">Anyone</option>
            {ctx.adults.map((m) => <option key={m.id} value={m.id}>{m.display_name}</option>)}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className="field">
            <div className="flex items-baseline justify-between gap-2">
              <label htmlFor={ids.due}>Deadline</label>
              {due && <button type="button" className="text-xs font-medium text-primary" onClick={() => setDue('')}>Clear</button>}
            </div>
            <input id={ids.due} type="date" value={due} onChange={(e) => setDue(e.target.value)} className="control" />
          </div>
          <div className="field">
            <label htmlFor={ids.project}>Project</label>
            <select id={ids.project} value={project} onChange={(e) => setProject(e.target.value)} className="control">
              <option value="">None</option>
              {projectChoices.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
            </select>
          </div>
        </div>
        <div className="field">
          <label htmlFor={ids.notes}>Notes</label>
          <textarea id={ids.notes} rows={2} maxLength={4000} value={notes} onChange={(e) => setNotes(e.target.value)} className="control" />
        </div>
        {dirty && <Button type="submit">Save changes</Button>}
      </form>

      <Subtasks ctx={ctx} task={task} subtasks={subtasks} />

      {!task.parent_id && !task.project_id && task.status === 'open' && subtasks.length > 0 && <MakeProject task={task} steps={subtasks.length} />}

      {task.status === 'open' && (
        <div className="grid grid-cols-2 gap-2">
          <div className="field">
            <label htmlFor={ids.week}>Week</label>
            <select id={ids.week} value={task.week_start ?? ''} className="control"
              onChange={(e) => plan(e.target.value || null, null)}>
              {weeks.map((w) => <option key={w ?? 'later'} value={w ?? ''}>
                {w ? relativeWeek(w, ctx.today) ?? `Week of ${dateLabel(w, { month: 'short', day: 'numeric' })}` : 'Later (not planned)'}
              </option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor={ids.day}>Day</label>
            <select id={ids.day} value={task.day ?? ''} className="control" disabled={!task.week_start}
              onChange={(e) => plan(task.week_start, e.target.value || null)}>
              <option value="">Any day</option>
              {task.week_start && Array.from({ length: 7 }, (_, i) => addDays(task.week_start!, i)).map((d) => (
                <option key={d} value={d}>{dateLabel(d, { weekday: 'long' })}</option>
              ))}
            </select>
          </div>
        </div>
      )}

      {task.status === 'done' && task.completed_at && (
        <p className="text-sm text-muted-foreground">
          Done {formatDateTime(new Date(task.completed_at))}
          {task.completed_by && ` by ${nameFromEmail(task.completed_by)}`}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {task.status === 'open' && (
          <Secondary onClick={() => {
            ctx.setOpen(null)
            ctx.run({ kind: 'drop', id: task.id, dropped: true }, { label: `Dropped “${task.title}”`, action: { kind: 'drop', id: task.id, dropped: false } })
          }}>Drop</Secondary>
        )}
        {confirmDelete ? (
          <Button className="ml-auto bg-red-700 text-white hover:bg-red-800" onClick={() => { ctx.setOpen(null); ctx.run({ kind: 'delete', id: task.id }) }}>
            Yes, delete for good
          </Button>
        ) : (
          <Button className="ml-auto bg-transparent text-red-700 hover:bg-muted dark:text-red-300" onClick={() => setConfirmDelete(true)}>Delete</Button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">Drop keeps the task and its history (bring it back under Projects). Delete removes it completely.</p>
    </div>
  )
}

/** A task that grew steps is really a small project: offer to turn it into one. */
function MakeProject({ task, steps }: { task: Task; steps: number }) {
  const promote = usePromoteTask(task.household_id)
  const navigate = useNavigate()
  const [confirming, setConfirming] = useState(false)
  if (!confirming) return (
    <Secondary className="min-h-10 text-sm" onClick={() => setConfirming(true)}>Make it a project</Secondary>
  )
  return (
    <div className="space-y-2 rounded-lg border border-border bg-muted p-3 text-sm">
      <p>
        “{task.title}” becomes a project. Its {steps} {steps === 1 ? 'step becomes a task' : 'steps become tasks'} in it
        {task.week_start ? ', still planned for the same week' : ''}, and this task goes away.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button className="min-h-10" disabled={promote.isPending}
          onClick={() => promote.mutate(task.id, { onSuccess: () => navigate('/todo/projects') })}>
          {promote.isPending ? 'Making the project…' : 'Make it a project'}
        </Button>
        <Secondary className="min-h-10" onClick={() => setConfirming(false)}>Cancel</Secondary>
      </div>
      {promote.error && <p role="alert" className="text-red-700 dark:text-red-300">Not done. {promote.error.message}</p>}
    </div>
  )
}

function Subtasks({ ctx, task, subtasks }: { ctx: Ctx; task: Task; subtasks: Task[] }) {
  return (
    <section className="space-y-1" aria-label={`Steps for ${task.title}`}>
      <h4 className="text-sm font-medium">Steps</h4>
      {subtasks.length > 0 && (
        <ul>
          {subtasks.map((sub) => (
            <li key={sub.id} className="flex items-center gap-1">
              <Check small checked={sub.status === 'done'} label={`${sub.title} done`}
                onChange={(value) => ctx.run({ kind: 'done', id: sub.id, done: value })} />
              <span className="flex-1 text-sm">
                <span className={cn(sub.status === 'done' && 'text-muted-foreground line-through')}>{sub.title}</span>
                {sub.status === 'done' && sub.completed_by && <span className="ml-1 text-xs text-muted-foreground">{nameFromEmail(sub.completed_by)}</span>}
              </span>
              <button type="button" aria-label={`Remove step ${sub.title}`} className="min-h-11 min-w-11 text-muted-foreground hover:text-foreground"
                onClick={() => ctx.run({ kind: 'delete', id: sub.id })}>×</button>
            </li>
          ))}
        </ul>
      )}
      <QuickAdd placeholder="Add a step" onAdd={(title) => ctx.run({ kind: 'create', task: { id: crypto.randomUUID(), title, parent_id: task.id } })} />
      {subtasks.length > 0 && <p className="text-xs text-muted-foreground">Steps and the task are checked off separately.</p>}
    </section>
  )
}
