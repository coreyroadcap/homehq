// Weekly task planning, run against the real migrations on in-memory SQLite.
import { readdirSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { describe, expect, it } from 'vitest'
import {
  createTask, deleteTask, editTask, getTasks, planTask, readNewTask, readTaskEdit, readTaskPlan, reorderTasks, promoteTaskToProject, setTaskDone, setTaskDropped,
} from './tasks'
import type { Db, Value } from './store'
import { deleteProject, getProjects, saveProject } from './projects'
import { addDays, projectProgress, summarizeWeek, sundayOf } from '../shared/tasks'

const dir = new URL('../migrations/', import.meta.url)
const files = readdirSync(dir).filter((n) => n.endsWith('.sql')).sort()

function setup() {
  const raw = new DatabaseSync(':memory:')
  raw.exec('pragma foreign_keys = on')
  for (const file of files) raw.exec(readFileSync(new URL(file, dir), 'utf8'))
  const db: Db = {
    async all<T>(sql: string, ...params: Value[]) { return raw.prepare(sql).all(...params) as T[] },
    async batch(statements) {
      raw.exec('begin')
      try {
        for (const { sql, params } of statements) raw.prepare(sql).run(...params)
        raw.exec('commit')
      } catch (error) {
        raw.exec('rollback')
        throw error
      }
    },
  }
  raw.exec(`insert into households (id, name, time_zone, created_at) values
    ('${home}', 'Fixture home', 'America/New_York', '2026-01-01T00:00:00Z'),
    ('${otherHome}', 'Other home', 'America/New_York', '2026-01-02T00:00:00Z');
    insert into household_members (id, household_id, display_name, member_type, display_color) values
    ('${adult}', '${home}', 'Adult', 'adult', '#336699'),
    ('${child}', '${home}', 'Kid', 'child', '#993366')`)
  return { db, raw }
}

const home = '10000000-0000-4000-8000-000000000001'
const otherHome = '10000000-0000-4000-8000-000000000002'
const adult = '20000000-0000-4000-8000-000000000001'
const child = '20000000-0000-4000-8000-000000000002'
const id = (n: number) => `50000000-0000-4000-8000-${String(n).padStart(12, '0')}`

// Week of Sunday 2026-12-13. Times are New York local (UTC-5).
const week = '2026-12-13'
const nextWeek = '2026-12-20'
const saturdayEvening = new Date('2026-12-12T23:00:00Z') // Sat 6 PM local
const sundayNight = new Date('2026-12-14T04:30:00Z') // Sun 11:30 PM local
const monday = new Date('2026-12-14T15:00:00Z') // Mon 10 AM local

const commitments = async (db: Db, taskId: string) =>
  (await getTasks(db, home)).commitments.filter((c) => c.task_id === taskId)

describe('weekly tasks', () => {
  it('captures to the backlog and commits to a week with the planned cutoff', async () => {
    const { db } = setup()
    const task = await createTask(db, home, readNewTask({ id: id(1), title: '  Call the plumber ' }), 'a@example.com', saturdayEvening)
    expect(task).toMatchObject({ title: 'Call the plumber', week_start: null, status: 'open', created_by: 'a@example.com' })
    expect(await commitments(db, id(1))).toEqual([])

    await planTask(db, home, { id: id(1), week_start: week, day: null }, 'a@example.com', saturdayEvening)
    await createTask(db, home, { id: id(2), title: 'Sunday plan', week_start: week }, null, sundayNight)
    await createTask(db, home, { id: id(3), title: 'Came up Monday', week_start: week, day: '2026-12-14' }, null, monday)
    const list = await getTasks(db, home)
    expect(list.commitments.map((c) => [c.task_id, c.planned])).toEqual([[id(1), 1], [id(2), 1], [id(3), 0]])
    expect(summarizeWeek(list.commitments, week)).toEqual({ planned: 2, plannedDone: 0, added: 1, addedDone: 0 })
  })

  it('records who completed work and keeps subtasks separate from their parent', async () => {
    const { db } = setup()
    await createTask(db, home, { id: id(1), title: 'Clean garage', week_start: week }, null, saturdayEvening)
    await createTask(db, home, { id: id(2), title: 'Sweep', parent_id: id(1) }, null)
    await createTask(db, home, { id: id(3), title: 'Sort bins', parent_id: id(1) }, null)

    const sub = await setTaskDone(db, home, id(2), true, 'b@example.com', monday)
    expect(sub).toMatchObject({ status: 'done', completed_by: 'b@example.com', completed_at: monday.toISOString() })
    expect((await getTasks(db, home)).tasks.find((t) => t.id === id(1))!.status).toBe('open')
    await setTaskDone(db, home, id(3), true, 'b@example.com', monday)
    expect((await getTasks(db, home)).tasks.find((t) => t.id === id(1))!.status).toBe('open')

    await setTaskDone(db, home, id(1), true, 'a@example.com', monday)
    let list = await getTasks(db, home)
    expect(summarizeWeek(list.commitments, week)).toEqual({ planned: 1, plannedDone: 1, added: 0, addedDone: 0 })
    expect(list.commitments[0]).toMatchObject({ outcome: 'done', decided_by: 'a@example.com' })

    await setTaskDone(db, home, id(1), false, 'a@example.com', monday)
    list = await getTasks(db, home)
    expect(list.tasks.find((t) => t.id === id(1))).toMatchObject({ status: 'open', completed_at: null, completed_by: null })
    expect(list.commitments[0].outcome).toBeNull()

    await expect(createTask(db, home, { id: id(4), title: 'Nested', parent_id: id(2) }, null)).rejects.toThrow(/own subtasks/)
    await expect(planTask(db, home, { id: id(2), week_start: week, day: null }, null)).rejects.toThrow(/parent/)
  })

  it('keeps planning history when unfinished work moves on', async () => {
    const { db } = setup()
    await createTask(db, home, { id: id(1), title: 'Fix fence', week_start: week, day: '2026-12-15' }, null, saturdayEvening)
    // A week later it is unfinished: one person moves it to the next week.
    const later = new Date('2026-12-20T14:00:00Z')
    await planTask(db, home, { id: id(1), week_start: nextWeek, day: null }, 'b@example.com', later)
    let history = await commitments(db, id(1))
    expect(history.map((c) => [c.week_start, c.outcome, c.planned])).toEqual([[week, 'moved', 1], [nextWeek, null, 1]])
    expect(history[0].decided_by).toBe('b@example.com')

    // Back to the backlog, then dropped, then brought back: every week's row stays.
    await planTask(db, home, { id: id(1), week_start: null, day: null }, null, later)
    history = await commitments(db, id(1))
    expect(history.map((c) => c.outcome)).toEqual(['moved', 'backlog'])
    await setTaskDropped(db, home, id(1), true, null)
    expect((await getTasks(db, home)).tasks[0].status).toBe('dropped')
    await setTaskDropped(db, home, id(1), false, null)
    expect((await getTasks(db, home)).tasks[0].status).toBe('open')
    expect(summarizeWeek((await getTasks(db, home)).commitments, week)).toEqual({ planned: 1, plannedDone: 0, added: 0, addedDone: 0 })
  })

  it('undo of a fresh move leaves no stray history, and returning to a week reuses its row', async () => {
    const { db } = setup()
    await createTask(db, home, { id: id(1), title: 'Paint door', week_start: week }, null, saturdayEvening)
    await planTask(db, home, { id: id(1), week_start: nextWeek, day: null }, null, monday)
    await planTask(db, home, { id: id(1), week_start: week, day: null, undo: true }, null, monday)
    const history = await commitments(db, id(1))
    expect(history.map((c) => [c.week_start, c.outcome, c.planned, c.committed_at]))
      .toEqual([[week, null, 1, saturdayEvening.toISOString()]])
  })

  it('validates weeks, days and owners', async () => {
    const { db } = setup()
    expect(() => readTaskPlan({ id: id(1), week_start: '2026-12-14', day: null })).toThrow(/Sunday/)
    expect(() => readTaskPlan({ id: id(1), week_start: week, day: '2026-12-20' })).toThrow(/inside that week/)
    expect(() => readTaskPlan({ id: id(1), week_start: null, day: '2026-12-14' })).toThrow(/inside that week/)
    expect(() => readNewTask({ id: id(1), title: '   ' })).toThrow(/name/)
    await expect(createTask(db, home, { id: id(1), title: 'Kid task', owner_member_id: child }, null)).rejects.toThrow(/adult/)
    const owned = await createTask(db, home, { id: id(1), title: 'Adult task', owner_member_id: adult }, null)
    expect(owned.owner_member_id).toBe(adult)
    const edited = await editTask(db, home, { id: id(1), title: 'Renamed', notes: 'n', owner_member_id: null })
    expect(edited).toMatchObject({ title: 'Renamed', notes: 'n', owner_member_id: null })
  })

  it('orders tasks within a list and keeps households apart', async () => {
    const { db } = setup()
    for (const n of [1, 2, 3]) await createTask(db, home, { id: id(n), title: `T${n}`, week_start: week, day: '2026-12-14' }, null)
    expect((await getTasks(db, home)).tasks.map((t) => t.sort_order)).toEqual([0, 1, 2])
    await reorderTasks(db, home, [id(3), id(1), id(2)])
    expect((await getTasks(db, home)).tasks.map((t) => t.id)).toEqual([id(3), id(1), id(2)])

    await createTask(db, otherHome, { id: id(9), title: 'Theirs' }, null)
    await expect(reorderTasks(db, home, [id(9)])).rejects.toThrow(/no longer exists/)
    await expect(setTaskDone(db, home, id(9), true, null)).rejects.toThrow(/no longer exists/)
    await deleteTask(db, home, id(9))
    expect((await getTasks(db, otherHome)).tasks).toHaveLength(1)
  })

  it('deletes a task with its subtasks and history', async () => {
    const { db } = setup()
    await createTask(db, home, { id: id(1), title: 'Parent', week_start: week }, null)
    await createTask(db, home, { id: id(2), title: 'Child', parent_id: id(1) }, null)
    await deleteTask(db, home, id(1))
    expect(await getTasks(db, home)).toEqual({ tasks: [], commitments: [] })
  })
})

describe('project tasks', () => {
  const projectId = '70000000-0000-4000-8000-000000000001'
  const addProject = (db: Db, household = home) => saveProject(db, household, {
    id: projectId, title: 'Kids’ bathroom', priority: 'must', status: 'in_progress', target: '2027-03-01', notes: null, depends_on: [],
  }, null)

  it('creates tasks in a project with deadlines and counts progress once per task', async () => {
    const { db } = setup()
    await addProject(db)
    await createTask(db, home, readNewTask({ id: id(1), title: 'Pick tile', project_id: projectId, due_date: '2026-12-20' }), null)
    await createTask(db, home, readNewTask({ id: id(2), title: 'Order vanity', project_id: projectId, due_date: '2026-12-10' }), null)
    await createTask(db, home, readNewTask({ id: id(3), title: 'Grout', project_id: projectId, week_start: week }), null)
    await createTask(db, home, readNewTask({ id: id(4), title: 'Step', parent_id: id(1) }), null)
    await createTask(db, home, readNewTask({ id: id(5), title: 'Not in it' }), null)
    await setTaskDone(db, home, id(3), true, null)
    await setTaskDone(db, home, id(4), true, null)
    const { tasks } = await getTasks(db, home)
    expect(tasks.find((t) => t.id === id(1))).toMatchObject({ project_id: projectId, due_date: '2026-12-20', week_start: null })
    expect(projectProgress(tasks, projectId, '2026-12-13')).toEqual({ total: 3, done: 1, nextDue: '2026-12-10', overdue: 1 })

    await setTaskDropped(db, home, id(2), true, null)
    expect(projectProgress((await getTasks(db, home)).tasks, projectId, '2026-12-13'))
      .toEqual({ total: 2, done: 1, nextDue: '2026-12-20', overdue: 0 })
  })

  it('checks projects and deadlines', async () => {
    const { db } = setup()
    await addProject(db)
    expect(() => readNewTask({ id: id(1), title: 'X', due_date: '2026-02-30' })).toThrow(/deadline/)
    await expect(createTask(db, home, { id: id(1), title: 'X', project_id: '70000000-0000-4000-8000-000000000009' }, null))
      .rejects.toThrow(/project no longer exists/)
    await createTask(db, otherHome, { id: id(2), title: 'Theirs' }, null)
    await expect(createTask(db, otherHome, { id: id(3), title: 'Y', project_id: projectId }, null)).rejects.toThrow(/project no longer exists/)
    await createTask(db, home, { id: id(4), title: 'Parent', project_id: projectId }, null)
    await expect(createTask(db, home, { id: id(5), title: 'Sub', parent_id: id(4), project_id: projectId }, null)).rejects.toThrow(/follow/)
  })

  it('moves a task between projects and keeps project and deadline when an older app edits it', async () => {
    const { db } = setup()
    await addProject(db)
    await createTask(db, home, { id: id(1), title: 'Loose' }, null)
    await editTask(db, home, readTaskEdit({ id: id(1), title: 'Loose', notes: null, owner_member_id: null, project_id: projectId, due_date: '2027-01-05' }))
    let task = await editTask(db, home, readTaskEdit({ id: id(1), title: 'Renamed', notes: null, owner_member_id: null }))
    expect(task).toMatchObject({ title: 'Renamed', project_id: projectId, due_date: '2027-01-05' })
    task = await editTask(db, home, readTaskEdit({ id: id(1), title: 'Renamed', notes: null, owner_member_id: null, project_id: null, due_date: '' }))
    expect(task).toMatchObject({ project_id: null, due_date: null })
  })

  it('keeps tasks when their project is deleted', async () => {
    const { db } = setup()
    await addProject(db)
    await createTask(db, home, { id: id(1), title: 'Pick tile', project_id: projectId, week_start: week }, null)
    await deleteProject(db, home, projectId)
    expect((await getTasks(db, home)).tasks[0]).toMatchObject({ id: id(1), project_id: null, week_start: week })
  })
})

describe('turning a task into a project', () => {
  const projectId = '70000000-0000-4000-8000-000000000002'

  it('moves the steps into a new project, keeping this week’s plan, and removes the task', async () => {
    const { db } = setup()
    await createTask(db, home, { id: id(1), title: 'Living room ceiling', notes: 'Flat white', owner_member_id: adult,
      week_start: week, day: '2026-12-16', due_date: '2027-01-10' }, null, saturdayEvening)
    await createTask(db, home, { id: id(2), title: 'Sand', parent_id: id(1) }, null)
    await createTask(db, home, { id: id(3), title: 'Paint', parent_id: id(1) }, null)
    await createTask(db, home, { id: id(4), title: 'Patch', parent_id: id(1) }, null)
    await setTaskDone(db, home, id(4), true, null)
    await promoteTaskToProject(db, home, id(1), projectId, 'a@example.com', monday)

    const [project] = await getProjects(db, home)
    expect(project).toMatchObject({ id: projectId, title: 'Living room ceiling', notes: 'Flat white', target: '2027-01-10',
      priority: 'must', status: 'in_progress', updated_by: 'a@example.com' })
    const { tasks } = await getTasks(db, home)
    expect(tasks.map((t) => t.id).sort()).toEqual([id(2), id(3), id(4)])
    expect(tasks.find((t) => t.id === id(2))).toMatchObject({ parent_id: null, project_id: projectId, owner_member_id: adult,
      week_start: week, day: '2026-12-16' })
    expect(tasks.find((t) => t.id === id(4))).toMatchObject({ project_id: projectId, status: 'done', week_start: null })
    expect(await commitments(db, id(2))).toHaveLength(1)
    expect(await commitments(db, id(1))).toHaveLength(0)
  })

  it('leaves steps unplanned when the task was stuck in an earlier week', async () => {
    const { db } = setup()
    await createTask(db, home, { id: id(1), title: 'Old', week_start: '2026-12-06' }, null, saturdayEvening)
    await createTask(db, home, { id: id(2), title: 'Step', parent_id: id(1) }, null)
    await promoteTaskToProject(db, home, id(1), projectId, null, monday)
    expect((await getProjects(db, home))[0].status).toBe('not_started')
    expect((await getTasks(db, home)).tasks[0]).toMatchObject({ id: id(2), week_start: null, project_id: projectId })
  })

  it('refuses tasks without steps, steps, project tasks and finished tasks', async () => {
    const { db } = setup()
    await createTask(db, home, { id: id(1), title: 'Alone' }, null)
    await expect(promoteTaskToProject(db, home, id(1), projectId, null)).rejects.toThrow(/Add steps/)
    await createTask(db, home, { id: id(2), title: 'Step', parent_id: id(1) }, null)
    await expect(promoteTaskToProject(db, home, id(2), projectId, null)).rejects.toThrow(/whole task/)
    await setTaskDone(db, home, id(1), true, null)
    await expect(promoteTaskToProject(db, home, id(1), projectId, null)).rejects.toThrow(/Reopen/)
    await expect(promoteTaskToProject(db, otherHome, id(1), projectId, null)).rejects.toThrow(/no longer exists/)
    expect(await getProjects(db, home)).toEqual([])
  })
})

describe('week dates', () => {
  it('finds the Sunday of a week', () => {
    expect(sundayOf('2026-12-12')).toBe('2026-12-06')
    expect(sundayOf('2026-12-13')).toBe('2026-12-13')
    expect(addDays('2026-12-27', 7)).toBe('2027-01-03')
  })
})
