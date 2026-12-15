// Tasks planned weekly. Each write gathers what it needs, then applies its changes in one atomic batch.
import {
  inWeek, isDate, isSunday, sundayOf, type Commitment, type NewTask, type Task, type TaskEdit, type TaskList, type TaskPlan,
} from '../shared/tasks'
import { UserError, type Db, type Statement } from './store'

const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const statement = (sql: string, ...params: (string | number | null)[]): Statement => ({ sql, params })

/** How long an undo of a move may remove the commitment that move created. */
const undoWindowMs = 60 * 60 * 1000

function localDate(instant: Date, timeZone: string) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en', {
    timeZone, calendar: 'iso8601', numberingSystem: 'latn', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(instant).map(({ type, value }) => [type, value]))
  return `${parts.year.padStart(4, '0')}-${parts.month}-${parts.day}`
}

async function timeZoneOf(db: Db, householdId: string) {
  const row = (await db.all<{ time_zone: string }>('select time_zone from households where id = ?', householdId))[0]
  if (!row) throw new UserError('That household no longer exists.')
  return row.time_zone
}

async function findTask(db: Db, householdId: string, id: string) {
  const task = (await db.all<Task>('select * from tasks where household_id = ? and id = ?', householdId, id))[0]
  if (!task) throw new UserError('That task no longer exists.')
  return task
}

export async function getTasks(db: Db, householdId: string): Promise<TaskList> {
  const tasks = await db.all<Task>(
    'select * from tasks where household_id = ? order by sort_order, created_at, id', householdId)
  const commitments = await db.all<Commitment>(
    `select task_id, week_start, committed_at, planned, outcome, decided_at, decided_by from task_commitments
      where household_id = ? order by week_start, committed_at`, householdId)
  return { tasks, commitments }
}

const trimmed = (value: unknown, label: string, max: number) => {
  if (value === null || value === undefined) return null
  if (typeof value !== 'string') throw new UserError(`Enter ${label} as text.`)
  const text = value.trim()
  if (text.length > max) throw new UserError(`Keep ${label} under ${max.toLocaleString('en-US')} characters.`)
  return text || null
}

function readTitle(value: unknown) {
  const title = trimmed(value, 'the task', 200)
  if (!title) throw new UserError('Give the task a name.')
  return title
}

function readPlan(week: unknown, day: unknown) {
  const weekStart = week === null || week === undefined ? null : week
  if (weekStart !== null && !isSunday(weekStart)) throw new UserError('Pick a week that starts on a Sunday.')
  const onDay = day === null || day === undefined ? null : day
  if (onDay !== null && (!isDate(onDay) || !weekStart || !inWeek(onDay, weekStart as string))) {
    throw new UserError('Pick a day inside that week.')
  }
  return { weekStart: weekStart as string | null, day: onDay as string | null }
}

function readId(value: unknown, message: string) {
  if (value === null || value === undefined) return null
  if (typeof value !== 'string' || !uuid.test(value)) throw new UserError(message)
  return value
}

function readDue(value: unknown) {
  if (value === null || value === undefined || value === '') return null
  if (!isDate(value)) throw new UserError('Pick a valid deadline.')
  return value
}

export function readNewTask(value: unknown): NewTask {
  if (!value || typeof value !== 'object') throw new UserError('Missing task details.')
  const v = value as Record<string, unknown>
  if (typeof v.id !== 'string' || !uuid.test(v.id)) throw new UserError('Missing task id.')
  const parent = v.parent_id ?? null
  if (parent !== null && (typeof parent !== 'string' || !uuid.test(parent))) throw new UserError('Missing the parent task.')
  const owner = v.owner_member_id ?? null
  if (owner !== null && typeof owner !== 'string') throw new UserError('Pick an owner.')
  const { weekStart, day } = readPlan(v.week_start, v.day)
  if (parent && weekStart) throw new UserError('Subtasks follow their parent task’s week.')
  return {
    id: v.id, title: readTitle(v.title), parent_id: parent as string | null, notes: trimmed(v.notes, 'notes', 4000),
    owner_member_id: owner as string | null, week_start: weekStart, day,
    project_id: readId(v.project_id, 'Pick a project.'), due_date: readDue(v.due_date),
  }
}

export function readTaskEdit(value: unknown): TaskEdit {
  if (!value || typeof value !== 'object') throw new UserError('Missing task details.')
  const v = value as Record<string, unknown>
  if (typeof v.id !== 'string') throw new UserError('Missing task id.')
  const owner = v.owner_member_id ?? null
  if (owner !== null && typeof owner !== 'string') throw new UserError('Pick an owner.')
  const edit: TaskEdit = { id: v.id, title: readTitle(v.title), notes: trimmed(v.notes, 'notes', 4000), owner_member_id: owner as string | null }
  if ('project_id' in v) edit.project_id = readId(v.project_id, 'Pick a project.')
  if ('due_date' in v) edit.due_date = readDue(v.due_date)
  return edit
}

export function readTaskPlan(value: unknown): TaskPlan {
  if (!value || typeof value !== 'object') throw new UserError('Missing the plan.')
  const v = value as Record<string, unknown>
  if (typeof v.id !== 'string') throw new UserError('Missing task id.')
  const { weekStart, day } = readPlan(v.week_start, v.day)
  return { id: v.id, week_start: weekStart, day, undo: v.undo === true }
}

async function checkOwner(db: Db, householdId: string, ownerId: string | null | undefined) {
  if (!ownerId) return
  const rows = await db.all<{ member_type: string }>(
    'select member_type from household_members where household_id = ? and id = ? and active = 1', householdId, ownerId)
  if (!rows.length) throw new UserError('That owner is no longer in the household.')
  if (rows[0].member_type !== 'adult') throw new UserError('Only an adult can own a task.')
}

async function checkProject(db: Db, householdId: string, projectId: string | null | undefined) {
  if (!projectId) return
  const rows = await db.all('select 1 from house_projects where household_id = ? and id = ?', householdId, projectId)
  if (!rows.length) throw new UserError('That project no longer exists.')
}

/** The next sort position at the end of a list (a day, a week's "any day" list, the backlog, or one task's subtasks). */
async function nextPosition(db: Db, householdId: string, where: { parentId: string | null; weekStart: string | null; day: string | null }) {
  const rows = await db.all<{ n: number | null }>(
    `select max(sort_order) as n from tasks where household_id = ? and status <> 'dropped'
      and parent_id is ? and week_start is ? and day is ?`,
    householdId, where.parentId, where.weekStart, where.day)
  return (rows[0]?.n ?? -1) + 1
}

/** Statements that commit a task to a week, reusing an earlier commitment to the same week if there is one. */
function commitStatements(householdId: string, taskId: string, weekStart: string, now: Date, timeZone: string) {
  // Cutoff: anything committed by the end of the week's Sunday counts as planned, so planning on Sunday still counts.
  const planned = localDate(now, timeZone) <= weekStart ? 1 : 0
  return [statement(
    `insert into task_commitments (household_id, task_id, week_start, committed_at, planned)
      values (?, ?, ?, ?, ?)
      on conflict (task_id, week_start) do update set outcome = null, decided_at = null, decided_by = null`,
    householdId, taskId, weekStart, now.toISOString(), planned)]
}

export async function createTask(db: Db, householdId: string, input: NewTask, email: string | null, now = new Date()) {
  const timeZone = await timeZoneOf(db, householdId)
  const existing = await db.all('select 1 from tasks where id = ?', input.id)
  if (existing.length) throw new UserError('That task already exists.')
  if (input.parent_id) {
    const parent = await findTask(db, householdId, input.parent_id)
    if (parent.parent_id) throw new UserError('Subtasks can’t have their own subtasks.')
    if (input.project_id) throw new UserError('Subtasks follow their parent task’s project.')
  }
  await checkOwner(db, householdId, input.owner_member_id)
  await checkProject(db, householdId, input.project_id)
  const weekStart = input.week_start ?? null
  const day = input.day ?? null
  const position = await nextPosition(db, householdId, { parentId: input.parent_id ?? null, weekStart, day })
  const at = now.toISOString()
  await db.batch([
    statement(
      `insert into tasks (id, household_id, parent_id, project_id, title, notes, owner_member_id, week_start, day, due_date,
          sort_order, created_at, created_by, updated_at)
        values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      input.id, householdId, input.parent_id ?? null, input.project_id ?? null, input.title, input.notes ?? null,
      input.owner_member_id ?? null, weekStart, day, input.due_date ?? null, position, at, email, at),
    ...(weekStart ? commitStatements(householdId, input.id, weekStart, now, timeZone) : []),
  ])
  return findTask(db, householdId, input.id)
}

export async function editTask(db: Db, householdId: string, input: TaskEdit) {
  const task = await findTask(db, householdId, input.id)
  await checkOwner(db, householdId, input.owner_member_id)
  const projectId = input.project_id === undefined ? task.project_id : input.project_id
  if (projectId !== task.project_id) {
    if (task.parent_id && projectId) throw new UserError('Subtasks follow their parent task’s project.')
    await checkProject(db, householdId, projectId)
  }
  const dueDate = input.due_date === undefined ? task.due_date : input.due_date
  await db.batch([statement(
    `update tasks set title = ?, notes = ?, owner_member_id = ?, project_id = ?, due_date = ?, updated_at = ?
      where household_id = ? and id = ?`,
    input.title, input.notes, input.owner_member_id, projectId, dueDate, new Date().toISOString(), householdId, input.id)])
  return findTask(db, householdId, input.id)
}

/**
 * Moves a task between the backlog, weeks and days. Leaving a week keeps that week's commitment as history
 * (outcome "moved" or "backlog"), except when undoing a move made in the last hour.
 */
export async function planTask(db: Db, householdId: string, plan: TaskPlan, email: string | null, now = new Date()) {
  const task = await findTask(db, householdId, plan.id)
  if (task.parent_id) throw new UserError('Subtasks follow their parent task’s week.')
  if (task.status !== 'open') throw new UserError('Reopen the task before planning it.')
  const timeZone = await timeZoneOf(db, householdId)
  const at = now.toISOString()
  const statements: Statement[] = []
  const weekChanged = task.week_start !== plan.week_start
  if (weekChanged && task.week_start) {
    const left = (await db.all<Commitment>(
      'select * from task_commitments where task_id = ? and week_start = ?', task.id, task.week_start))[0]
    if (plan.undo && left && now.getTime() - Date.parse(left.committed_at) < undoWindowMs) {
      statements.push(statement('delete from task_commitments where task_id = ? and week_start = ?', task.id, task.week_start))
    } else {
      statements.push(statement(
        `update task_commitments set outcome = ?, decided_at = ?, decided_by = ?
          where task_id = ? and week_start = ? and outcome is null`,
        plan.week_start ? 'moved' : 'backlog', at, email, task.id, task.week_start))
    }
  }
  if (weekChanged && plan.week_start) statements.push(...commitStatements(householdId, task.id, plan.week_start, now, timeZone))
  const sameList = !weekChanged && task.day === plan.day
  const position = sameList ? task.sort_order
    : await nextPosition(db, householdId, { parentId: null, weekStart: plan.week_start, day: plan.day })
  statements.push(statement(
    'update tasks set week_start = ?, day = ?, sort_order = ?, updated_at = ? where household_id = ? and id = ?',
    plan.week_start, plan.day, position, at, householdId, task.id))
  await db.batch(statements)
  return findTask(db, householdId, task.id)
}

/** Saves a new order for one list of tasks. */
export async function reorderTasks(db: Db, householdId: string, ids: unknown) {
  if (!Array.isArray(ids) || ids.some((id) => typeof id !== 'string')) throw new UserError('Missing the new order.')
  if (new Set(ids).size !== ids.length) throw new UserError('A task appears twice in the new order.')
  const found = ids.length ? await db.all<{ id: string }>(
    `select id from tasks where household_id = ? and id in (${ids.map(() => '?').join(', ')})`, householdId, ...ids) : []
  if (found.length !== ids.length) throw new UserError('One of those tasks no longer exists. Reload and try again.')
  const at = new Date().toISOString()
  await db.batch(ids.map((id, index) => statement(
    'update tasks set sort_order = ?, updated_at = ? where household_id = ? and id = ?', index, at, householdId, id)))
}

/** Completes or reopens a task or subtask. Parents and subtasks never complete each other. */
export async function setTaskDone(db: Db, householdId: string, id: string, done: boolean, email: string | null, now = new Date()) {
  const task = await findTask(db, householdId, id)
  if (task.status === 'dropped') throw new UserError('Bring the task back before completing it.')
  if ((task.status === 'done') === done) return task
  const at = now.toISOString()
  const statements = [statement(
    `update tasks set status = ?, completed_at = ?, completed_by = ?, updated_at = ? where household_id = ? and id = ?`,
    done ? 'done' : 'open', done ? at : null, done ? email : null, at, householdId, id)]
  if (task.week_start) {
    statements.push(statement(
      'update task_commitments set outcome = ?, decided_at = ?, decided_by = ? where task_id = ? and week_start = ?',
      done ? 'done' : null, done ? at : null, done ? email : null, id, task.week_start))
  }
  await db.batch(statements)
  return findTask(db, householdId, id)
}

/** Drops a task without deleting it (its planning history stays), or brings it back. */
export async function setTaskDropped(db: Db, householdId: string, id: string, dropped: boolean, email: string | null, now = new Date()) {
  const task = await findTask(db, householdId, id)
  if (task.status === 'done') throw new UserError('Reopen the task first.')
  if ((task.status === 'dropped') === dropped) return task
  const at = now.toISOString()
  const statements = [statement(
    'update tasks set status = ?, updated_at = ? where household_id = ? and id = ?',
    dropped ? 'dropped' : 'open', at, householdId, id)]
  if (task.week_start) {
    statements.push(statement(
      'update task_commitments set outcome = ?, decided_at = ?, decided_by = ? where task_id = ? and week_start = ?',
      dropped ? 'dropped' : null, dropped ? at : null, dropped ? email : null, id, task.week_start))
  }
  await db.batch(statements)
  return findTask(db, householdId, id)
}

/** Deletes a task, its subtasks and its planning history for good. */
export async function deleteTask(db: Db, householdId: string, id: string) {
  await db.batch([
    statement(`delete from task_commitments where household_id = ? and task_id in
      (select id from tasks where household_id = ? and (id = ? or parent_id = ?))`, householdId, householdId, id, id),
    statement('delete from tasks where household_id = ? and parent_id = ?', householdId, id),
    statement('delete from tasks where household_id = ? and id = ?', householdId, id),
  ])
}

/**
 * Turns a task with steps into a house project: the steps become the project's tasks and the task itself goes away.
 * Open steps take over the task's week (and day) when it was planned for this week or later; otherwise they wait
 * unplanned. The task's deadline becomes the project's target and its notes the project's notes.
 */
export async function promoteTaskToProject(db: Db, householdId: string, taskId: string, projectId: string,
  email: string | null, now = new Date()) {
  if (!uuid.test(projectId)) throw new UserError('Missing project id.')
  const task = await findTask(db, householdId, taskId)
  if (task.parent_id) throw new UserError('Only a whole task can become a project, not one of its steps.')
  if (task.project_id) throw new UserError('That task is already part of a project.')
  if (task.status !== 'open') throw new UserError('Reopen the task before turning it into a project.')
  if (task.title.length > 120) throw new UserError('Shorten the task’s name to 120 characters first.')
  if (task.notes && task.notes.length > 2000) throw new UserError('Shorten the task’s notes to 2,000 characters first.')
  const steps = await db.all<Task>(
    'select * from tasks where household_id = ? and parent_id = ? order by sort_order, created_at', householdId, taskId)
  if (!steps.length) throw new UserError('Add steps to the task first. They become the project’s tasks.')
  if ((await db.all('select 1 from house_projects where id = ?', projectId)).length) throw new UserError('That project already exists.')

  const timeZone = await timeZoneOf(db, householdId)
  const currentWeek = sundayOf(localDate(now, timeZone))
  const keepWeek = task.week_start && task.week_start >= currentWeek ? task.week_start : null
  const keepDay = keepWeek ? task.day : null
  let position = await nextPosition(db, householdId, { parentId: null, weekStart: keepWeek, day: keepDay })
  const at = now.toISOString()
  const started = !!keepWeek || steps.some((s) => s.status === 'done')
  const statements: Statement[] = [statement(
    `insert into house_projects (id, household_id, title, priority, status, target, notes, created_at, updated_at, updated_by)
      values (?, ?, ?, 'must', ?, ?, ?, ?, ?, ?)`,
    projectId, householdId, task.title, started ? 'in_progress' : 'not_started', task.due_date, task.notes, at, at, email)]
  for (const step of steps) {
    const planned = step.status === 'open' && keepWeek
    statements.push(statement(
      `update tasks set parent_id = null, project_id = ?, owner_member_id = coalesce(owner_member_id, ?),
          week_start = ?, day = ?, sort_order = ?, updated_at = ? where household_id = ? and id = ?`,
      projectId, task.owner_member_id, planned ? keepWeek : null, planned ? keepDay : null, position++, at, householdId, step.id))
    if (planned) statements.push(...commitStatements(householdId, step.id, keepWeek, now, timeZone))
  }
  statements.push(
    statement('delete from task_commitments where household_id = ? and task_id = ?', householdId, taskId),
    statement('delete from tasks where household_id = ? and id = ?', householdId, taskId),
  )
  await db.batch(statements)
  return { project_id: projectId }
}

