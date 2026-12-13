import { useId, useMemo, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Button } from '@/components/ui/button'
import { ErrorMessage, Loading } from '@/components/ui/async-state'
import { cn } from '@/lib/utils'
import { useHousehold, useMembers, type Household } from '@/features/household/household'
import { nameFromEmail } from '@/features/questionnaire/questionnaire'
import { buildBoard, dueLabel, useTaskAction, useTasks, useToday } from '@/features/tasks/tasks'
import { TaskList, type Ctx } from '@/features/tasks/tasks-page'
import { projectProgress, type Task } from '@shared/tasks'
import {
  parseTarget, priorities, seasons, statuses, targetLabel, wouldCreateCycle,
  type HouseProject, type Priority, type ProjectInput, type Season, type Status,
} from '@shared/projects'
import {
  buildViews, groupByPriority, groupByTimeline, toInput, useDeleteProject, useProjects, useSaveProject, type ProjectView,
} from './projects'

export function ProjectsPage() {
  const household = useHousehold()
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold sm:text-3xl">House projects</h1>
        <p className="text-muted-foreground">The bigger jobs on the house: what must get done, what order they go in, and the tasks inside each one.</p>
      </header>
      {household.isPending ? <Loading>Loading the household…</Loading>
        : household.error ? <ErrorMessage message={`The household could not be loaded. ${household.error.message}`} retry={() => void household.refetch()} />
          : household.data?.setup_step !== 4 ? (
            <p>Finish <Link className="font-medium text-primary underline" to="/settings">household setup</Link> first.</p>
          ) : <Projects household={household.data} />}
    </div>
  )
}

/** Task rows inside project cards, sharing one open row and the household's task list. */
function useProjectTasks(household: Household, projects: HouseProject[]) {
  const tasks = useTasks(household.id)
  const members = useMembers(household.id)
  const action = useTaskAction(household.id)
  const today = useToday(household.time_zone)
  const [open, setOpen] = useState<string | null>(null)
  const board = useMemo(() => buildBoard(tasks.data?.tasks ?? [], today), [tasks.data, today])
  const ctx: Ctx = {
    board, projects, today, open, setOpen, inProject: true,
    adults: (members.data ?? []).filter((m) => m.active && m.member_type === 'adult'),
    run: (next) => action.mutate(next),
  }
  return { ctx, tasks: tasks.data?.tasks ?? [], error: action.error }
}

function Projects({ household }: { household: Household }) {
  const householdId = household.id
  const query = useProjects(householdId)
  const projectTasks = useProjectTasks(household, query.data ?? [])
  const [params, setParams] = useSearchParams()
  const view = params.get('view') === 'timeline' ? 'timeline' : 'priority'
  const [showDone, setShowDone] = useState(false)
  const [editing, setEditing] = useState<string | null>(null)

  const views = useMemo(() => buildViews(query.data ?? []), [query.data])
  if (query.isPending) return <Loading>Loading projects…</Loading>
  if (query.error) return <ErrorMessage message={`Projects could not be loaded. ${query.error.message}`} retry={() => void query.refetch()} />

  const projects = query.data
  const doneCount = projects.filter((p) => p.status === 'done').length
  const visible = [...views.values()].filter((v) => showDone || v.project.status !== 'done' || v.project.id === editing)
  const groups = view === 'timeline' ? groupByTimeline(visible) : groupByPriority(visible)

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <div role="tablist" aria-label="Arrange projects" className="grid flex-1 grid-cols-2 rounded-lg border border-border bg-muted p-1 sm:max-w-sm">
          {(['priority', 'timeline'] as const).map((tab) => (
            <button key={tab} type="button" role="tab" aria-selected={view === tab}
              className={cn('min-h-11 rounded-md text-sm font-medium text-muted-foreground', view === tab && 'bg-card text-foreground shadow-sm')}
              onClick={() => setParams(tab === 'timeline' ? { view: 'timeline' } : {}, { replace: true })}>
              {tab === 'priority' ? 'By priority' : 'Timeline'}
            </button>
          ))}
        </div>
        <Button onClick={() => setEditing('new')} disabled={editing === 'new'}>Add project</Button>
      </div>

      {editing === 'new' && (
        <ProjectEditor householdId={householdId} projects={projects} onDone={() => setEditing(null)} />
      )}

      {projects.length === 0 && editing !== 'new' && (
        <p className="panel text-muted-foreground">No projects yet. Add the first one.</p>
      )}

      {groups.map((group) => (
        <section key={group.key} aria-labelledby={`group-${group.key}`} className="space-y-2">
          <h2 id={`group-${group.key}`} className="flex items-baseline gap-2 text-lg font-semibold">
            {group.title} <span className="text-sm font-normal text-muted-foreground">{group.views.length}</span>
          </h2>
          {group.views.length === 0 && <p className="text-sm text-muted-foreground">Nothing here.</p>}
          <ul className="space-y-2">
            {group.views.map((v) => (
              <li key={v.project.id}>
                {editing === v.project.id
                  ? <ProjectEditor householdId={householdId} projects={projects} project={v.project} onDone={() => setEditing(null)} />
                  : <ProjectCard householdId={householdId} view={v} showPriority={view === 'timeline'} onEdit={() => setEditing(v.project.id)}
                    ctx={projectTasks.ctx} tasks={projectTasks.tasks} />}
              </li>
            ))}
          </ul>
        </section>
      ))}

      {projectTasks.error && <p role="alert" className="rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-900 dark:border-red-800 dark:bg-red-950 dark:text-red-100">
        Task not saved. {projectTasks.error.message}
      </p>}

      {doneCount > 0 && (
        <button type="button" className="min-h-11 text-sm font-medium text-primary underline-offset-4 hover:underline"
          onClick={() => setShowDone(!showDone)}>
          {showDone ? 'Hide finished projects' : `Show ${doneCount} finished ${doneCount === 1 ? 'project' : 'projects'}`}
        </button>
      )}
    </div>
  )
}

const statusStyle: Record<Status, string> = {
  not_started: 'border-input bg-background',
  scheduled: 'border-sky-500 bg-sky-50 text-sky-950 dark:bg-sky-950 dark:text-sky-50',
  in_progress: 'border-primary bg-primary/10',
  on_hold: 'border-zinc-400 bg-zinc-100 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-100',
  done: 'border-emerald-600 bg-emerald-50 text-emerald-950 dark:bg-emerald-950 dark:text-emerald-50',
}

const priorityLabel = (p: Priority) => priorities.find((x) => x.value === p)!.label

function ProjectCard({ householdId, view, showPriority, onEdit, ctx, tasks }: {
  householdId: string; view: ProjectView; showPriority: boolean; onEdit: () => void; ctx: Ctx; tasks: Task[]
}) {
  const { project, waitingOn, blocks } = view
  const save = useSaveProject(householdId)
  const [showTasks, setShowTasks] = useState(false)
  const progress = projectProgress(tasks, project.id, ctx.today)
  const tasksId = useId()
  const status = save.isPending ? save.variables.status : project.status
  const target = targetLabel(project.target)
  const statusId = useId()
  return (
    <article className={cn('panel space-y-2', project.status === 'done' && 'opacity-75')}>
      <div className="flex items-start justify-between gap-3">
        <button type="button" onClick={onEdit} className="min-h-11 flex-1 text-left">
          <h3 className={cn('font-semibold', project.status === 'done' && 'line-through')}><span className="sr-only">Edit </span>{project.title}</h3>
          <p className="text-sm text-muted-foreground">
            {[showPriority && priorityLabel(project.priority), target ?? 'No target'].filter(Boolean).join(' · ')}
          </p>
        </button>
        <label htmlFor={statusId} className="sr-only">Status of {project.title}</label>
        <select id={statusId} value={status}
          className={cn('min-h-11 shrink-0 rounded-md border px-2 text-sm font-medium', statusStyle[status])}
          onChange={(e) => save.mutate({ ...toInput(project), status: e.target.value as Status })}>
          {statuses.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
      </div>
      {waitingOn.length > 0 && (
        <p className="rounded-md bg-amber-100 px-2 py-1 text-sm text-amber-950 dark:bg-amber-900/60 dark:text-amber-50">
          Waiting on {waitingOn.map((p) => p.title).join(', ')}
        </p>
      )}
      {blocks.length > 0 && project.status !== 'done' && (
        <p className="text-sm text-muted-foreground">Do before {blocks.map((p) => p.title).join(', ')}</p>
      )}
      {project.notes && <p className="line-clamp-2 text-sm whitespace-pre-line">{project.notes}</p>}
      <div className="space-y-1">
        <button type="button" aria-expanded={showTasks} aria-controls={tasksId} onClick={() => setShowTasks(!showTasks)}
          className="flex min-h-11 w-full items-center gap-2 text-left text-sm">
          <span aria-hidden className="w-3 text-muted-foreground">{showTasks ? '▾' : '▸'}</span>
          <span className="font-medium">{progress.total ? `${progress.done} of ${progress.total} ${progress.total === 1 ? 'task' : 'tasks'} done` : 'Tasks'}</span>
          {progress.nextDue && project.status !== 'done' && (
            <span className={cn('ml-auto text-xs', progress.overdue ? 'font-semibold text-red-700 dark:text-red-300' : 'text-muted-foreground')}>
              {progress.overdue > 1 ? `${progress.overdue} overdue` : dueLabel(progress.nextDue, ctx.today)}
            </span>
          )}
        </button>
        {progress.total > 0 && (
          <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label={`${project.title} progress`}
            aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.done}>
            <div className="h-full rounded-full bg-primary" style={{ width: `${(progress.done / progress.total) * 100}%` }} />
          </div>
        )}
        {showTasks && <div id={tasksId}><ProjectTasks ctx={ctx} tasks={tasks} project={project} /></div>}
        {progress.total > 0 && progress.done === progress.total && project.status !== 'done' && (
          <div className="flex flex-wrap items-center gap-2 rounded-md bg-emerald-50 px-2 py-1 text-sm text-emerald-950 dark:bg-emerald-950 dark:text-emerald-50">
            <span className="flex-1">Every task is done.</span>
            <button type="button" className="min-h-10 font-semibold underline" onClick={() => save.mutate({ ...toInput(project), status: 'done' })}>
              Mark project done
            </button>
          </div>
        )}
      </div>
      {save.error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">Not saved. {save.error.message}</p>}
      {project.updated_by && <p className="text-xs text-muted-foreground">Updated by {nameFromEmail(project.updated_by)}</p>}
    </article>
  )
}

/** Open tasks first, soonest deadline first (no deadline last), then finished ones. */
function byDeadline(a: Task, b: Task) {
  return Number(a.status === 'done') - Number(b.status === 'done')
    || (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999')
    || a.created_at.localeCompare(b.created_at)
}

function ProjectTasks({ ctx, tasks, project }: { ctx: Ctx; tasks: Task[]; project: HouseProject }) {
  const list = tasks.filter((t) => t.project_id === project.id && !t.parent_id && t.status !== 'dropped').sort(byDeadline)
  const [title, setTitle] = useState('')
  const [due, setDue] = useState('')
  const ids = { title: useId(), due: useId() }
  function add(event: FormEvent) {
    event.preventDefault()
    if (!title.trim()) return
    ctx.run({ kind: 'create', task: { id: crypto.randomUUID(), title: title.trim(), project_id: project.id, due_date: due || null } })
    setTitle('')
  }
  return (
    <div className="space-y-2 pt-1">
      {list.length > 0 ? <TaskList ctx={ctx} tasks={list} sortable={false} />
        : <p className="text-sm text-muted-foreground">No tasks yet. Break the project into steps you can plan into a week.</p>}
      <form onSubmit={add} className="grid grid-cols-[1fr_auto] gap-2 sm:grid-cols-[1fr_10rem_auto]">
        <label htmlFor={ids.title} className="sr-only">New task for {project.title}</label>
        <input id={ids.title} value={title} maxLength={200} placeholder="Add a task" enterKeyHint="done" autoComplete="off"
          onChange={(e) => setTitle(e.target.value)} className="control col-span-2 sm:col-span-1" />
        <label htmlFor={ids.due} className="sr-only">Deadline (optional)</label>
        <input id={ids.due} type="date" value={due} onChange={(e) => setDue(e.target.value)} aria-describedby={`${ids.due}-hint`}
          className={cn('control', !due && 'text-muted-foreground')} />
        <Button type="submit" disabled={!title.trim()}>Add</Button>
      </form>
      <p id={`${ids.due}-hint`} className="text-xs text-muted-foreground">
        Deadline is optional. New tasks wait in the backlog until you plan them into a week.
      </p>
    </div>
  )
}

type TargetKind = 'none' | 'season' | 'date'

function ProjectEditor({ householdId, projects, project, onDone }: {
  householdId: string; projects: HouseProject[]; project?: HouseProject; onDone: () => void
}) {
  const save = useSaveProject(householdId)
  const remove = useDeleteProject(householdId)
  const [draft, setDraft] = useState<ProjectInput>(() => project ? toInput(project) : {
    id: crypto.randomUUID(), title: '', priority: 'must', status: 'not_started', target: null, notes: null, depends_on: [],
  })
  const parsed = parseTarget(draft.target)
  const thisYear = new Date().getFullYear()
  const upcoming = nextSeason(new Date())
  const [kind, setKind] = useState<TargetKind>(parsed?.kind ?? 'none')
  const [season, setSeason] = useState<Season>(parsed?.kind === 'season' ? parsed.season : upcoming.season)
  const [year, setYear] = useState(parsed?.kind === 'season' ? parsed.year : upcoming.year)
  const [date, setDate] = useState(parsed?.kind === 'date' ? parsed.date : '')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const ids = { title: useId(), status: useId(), notes: useId(), season: useId(), year: useId(), date: useId() }

  const dependsOn = useMemo(() => new Map(projects.map((p) => [p.id, p.depends_on])), [projects])
  const others = projects.filter((p) => p.id !== draft.id).sort((a, b) => a.title.localeCompare(b.title))
  const set = (patch: Partial<ProjectInput>) => setDraft((d) => ({ ...d, ...patch }))

  function submit(event: FormEvent) {
    event.preventDefault()
    const target = kind === 'season' ? `${year}-${season}` : kind === 'date' ? date || null : null
    save.mutate({ ...draft, target }, { onSuccess: onDone })
  }

  const years = Array.from({ length: 8 }, (_, i) => thisYear - 1 + i)
  if (parsed?.kind === 'season' && !years.includes(parsed.year)) years.push(parsed.year)

  return (
    <form onSubmit={submit} className="panel space-y-4 ring-2 ring-primary/40" aria-label={project ? `Edit ${project.title}` : 'New project'}>
      <div className="space-y-1">
        <label htmlFor={ids.title} className="text-sm font-medium">Project</label>
        <input id={ids.title} required maxLength={120} autoFocus={!project} value={draft.title}
          onChange={(e) => set({ title: e.target.value })}
          className="min-h-11 w-full rounded-md border border-input bg-background px-3" />
      </div>

      <fieldset className="space-y-1">
        <legend className="text-sm font-medium">Priority</legend>
        <div className="grid grid-cols-3 gap-2">
          {priorities.map((p) => (
            <label key={p.value} className={cn('flex min-h-11 cursor-pointer items-center justify-center rounded-md border px-2 text-center text-sm font-medium has-focus-visible:outline-2 has-focus-visible:outline-ring',
              draft.priority === p.value ? 'border-primary bg-primary text-primary-foreground' : 'border-input bg-background hover:bg-muted')}>
              <input type="radio" className="sr-only" name={`priority-${draft.id}`} checked={draft.priority === p.value}
                onChange={() => set({ priority: p.value })} />
              {p.label}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="space-y-1">
        <label htmlFor={ids.status} className="text-sm font-medium">Status</label>
        <select id={ids.status} value={draft.status} onChange={(e) => set({ status: e.target.value as Status })}
          className="min-h-11 w-full rounded-md border border-input bg-background px-2">
          {statuses.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Target</legend>
        <div className="grid grid-cols-3 gap-2">
          {([['none', 'Not yet'], ['season', 'Season'], ['date', 'Date']] as const).map(([value, label]) => (
            <label key={value} className={cn('flex min-h-11 cursor-pointer items-center justify-center rounded-md border text-sm font-medium has-focus-visible:outline-2 has-focus-visible:outline-ring',
              kind === value ? 'border-primary bg-primary/10' : 'border-input bg-background hover:bg-muted')}>
              <input type="radio" className="sr-only" name={`target-${draft.id}`} checked={kind === value} onChange={() => setKind(value)} />
              {label}
            </label>
          ))}
        </div>
        {kind === 'season' && (
          <div className="grid grid-cols-2 gap-2">
            <label htmlFor={ids.season} className="sr-only">Season</label>
            <select id={ids.season} value={season} onChange={(e) => setSeason(e.target.value as Season)}
              className="min-h-11 rounded-md border border-input bg-background px-2">
              {seasons.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
            <label htmlFor={ids.year} className="sr-only">Year</label>
            <select id={ids.year} value={year} onChange={(e) => setYear(Number(e.target.value))}
              className="min-h-11 rounded-md border border-input bg-background px-2">
              {years.sort().map((y) => <option key={y} value={y}>{season === 'winter' ? `${y}–${String(y + 1).slice(2)}` : y}</option>)}
            </select>
          </div>
        )}
        {kind === 'date' && (
          <>
            <label htmlFor={ids.date} className="sr-only">Target date</label>
            <input id={ids.date} type="date" required value={date} onChange={(e) => setDate(e.target.value)}
              className="min-h-11 w-full rounded-md border border-input bg-background px-3" />
          </>
        )}
      </fieldset>

      {others.length > 0 && (
        <fieldset className="space-y-1">
          <legend className="text-sm font-medium">Do this after</legend>
          <p className="text-sm text-muted-foreground">Projects that need to be finished first.</p>
          <ul className="grid gap-1 sm:grid-cols-2">
            {others.map((other) => {
              const checked = draft.depends_on.includes(other.id)
              const loop = !checked && wouldCreateCycle(draft.id, other.id, dependsOn)
              return (
                <li key={other.id}>
                  <label className={cn('flex min-h-11 items-center gap-3 rounded-md px-2', loop ? 'text-muted-foreground' : 'cursor-pointer hover:bg-muted')}>
                    <input type="checkbox" className="size-5" checked={checked} disabled={loop}
                      onChange={() => set({ depends_on: checked ? draft.depends_on.filter((d) => d !== other.id) : [...draft.depends_on, other.id] })} />
                    <span>{other.title}{loop && <span className="block text-xs">Already comes after this one</span>}</span>
                  </label>
                </li>
              )
            })}
          </ul>
        </fieldset>
      )}

      <div className="space-y-1">
        <label htmlFor={ids.notes} className="text-sm font-medium">Notes</label>
        <textarea id={ids.notes} rows={3} maxLength={2000} value={draft.notes ?? ''}
          onChange={(e) => set({ notes: e.target.value })}
          className="w-full rounded-md border border-input bg-background px-3 py-2" />
      </div>

      {(save.error || remove.error) && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-300">Not saved. {(save.error ?? remove.error)!.message}</p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save'}</Button>
        <Button type="button" className="bg-transparent text-foreground hover:bg-muted" onClick={onDone}>Cancel</Button>
        {project && (confirmDelete ? (
          <Button type="button" className="ml-auto bg-red-700 text-white hover:bg-red-800" disabled={remove.isPending}
            onClick={() => remove.mutate(project.id, { onSuccess: onDone })}>
            Yes, delete it
          </Button>
        ) : (
          <Button type="button" className="ml-auto bg-transparent text-red-700 hover:bg-muted dark:text-red-300" onClick={() => setConfirmDelete(true)}>
            Delete
          </Button>
        ))}
      </div>
    </form>
  )
}

/** The next season to start after today, as a sensible default target. */
function nextSeason(today: Date): { year: number; season: Season } {
  const month = today.getMonth() + 1
  const year = today.getFullYear()
  if (month <= 2) return { year, season: 'spring' }
  if (month <= 5) return { year, season: 'summer' }
  if (month <= 8) return { year, season: 'fall' }
  if (month <= 11) return { year, season: 'winter' }
  return { year: year + 1, season: 'spring' }
}
