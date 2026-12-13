// Reads and saves house projects and the order they depend on. Both adults share one household list.
import {
  isPriority, isStatus, parseTarget, wouldCreateCycle, type HouseProject, type ProjectInput,
} from '../shared/projects'
import { UserError, type Db, type Statement } from './store'

const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

type ProjectRow = Omit<HouseProject, 'depends_on'>

async function dependencyMap(db: Db, householdId: string) {
  const rows = await db.all<{ project_id: string; depends_on_id: string }>(
    'select project_id, depends_on_id from house_project_dependencies where household_id = ? order by project_id, depends_on_id',
    householdId)
  const map = new Map<string, string[]>()
  for (const row of rows) map.set(row.project_id, [...(map.get(row.project_id) ?? []), row.depends_on_id])
  return map
}

export async function getProjects(db: Db, householdId: string): Promise<HouseProject[]> {
  const rows = await db.all<ProjectRow>(
    'select * from house_projects where household_id = ? order by created_at, id', householdId)
  const deps = await dependencyMap(db, householdId)
  return rows.map((row) => ({ ...row, depends_on: deps.get(row.id) ?? [] }))
}

export function readProjectInput(value: unknown): ProjectInput {
  if (!value || typeof value !== 'object') throw new UserError('Missing project details.')
  const v = value as Record<string, unknown>
  if (typeof v.id !== 'string' || !uuid.test(v.id)) throw new UserError('Missing project id.')
  const title = typeof v.title === 'string' ? v.title.trim() : ''
  if (!title) throw new UserError('Give the project a name.')
  if (title.length > 120) throw new UserError('Keep the name under 120 characters.')
  if (!isPriority(v.priority)) throw new UserError('Pick a priority.')
  if (!isStatus(v.status)) throw new UserError('Pick a status.')
  const target = typeof v.target === 'string' && v.target ? v.target : null
  if (target && !parseTarget(target)) throw new UserError('Enter a valid target date or season.')
  const notes = typeof v.notes === 'string' && v.notes.trim() ? v.notes.trim() : null
  if (notes && notes.length > 2000) throw new UserError('Keep notes under 2,000 characters.')
  if (!Array.isArray(v.depends_on) || v.depends_on.some((d) => typeof d !== 'string')) {
    throw new UserError('Missing the projects this one waits on.')
  }
  return { id: v.id, title, priority: v.priority, status: v.status, target, notes, depends_on: [...new Set(v.depends_on as string[])] }
}

export async function saveProject(db: Db, householdId: string, input: ProjectInput, email: string | null) {
  const projects = await db.all<{ id: string; status: string; completed_at: string | null }>(
    'select id, status, completed_at from house_projects where household_id = ?', householdId)
  const byId = new Map(projects.map((p) => [p.id, p]))
  const existing = byId.get(input.id)
  if (!existing) {
    const elsewhere = await db.all('select 1 from house_projects where id = ?', input.id)
    if (elsewhere.length) throw new UserError('That project belongs to another household.')
  }

  const deps = await dependencyMap(db, householdId)
  deps.set(input.id, [])
  for (const dep of input.depends_on) {
    if (!byId.has(dep)) throw new UserError('One of the projects it waits on no longer exists.')
    if (wouldCreateCycle(input.id, dep, deps)) {
      throw new UserError('That would make projects wait on each other in a loop.')
    }
    deps.set(input.id, [...deps.get(input.id)!, dep])
  }

  const now = new Date().toISOString()
  const completedAt = input.status === 'done' ? (existing?.status === 'done' ? existing.completed_at : now) : null
  const statements: Statement[] = [
    {
      sql: `insert into house_projects (id, household_id, title, priority, status, target, notes, completed_at,
          created_at, updated_at, updated_by)
        values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        on conflict (id) do update set title = excluded.title, priority = excluded.priority, status = excluded.status,
          target = excluded.target, notes = excluded.notes, completed_at = excluded.completed_at,
          updated_at = excluded.updated_at, updated_by = excluded.updated_by
        where house_projects.household_id = excluded.household_id`,
      params: [input.id, householdId, input.title, input.priority, input.status, input.target, input.notes, completedAt,
        now, now, email],
    },
    { sql: 'delete from house_project_dependencies where project_id = ?', params: [input.id] },
    ...input.depends_on.map((dep): Statement => ({
      sql: 'insert into house_project_dependencies (household_id, project_id, depends_on_id) values (?, ?, ?)',
      params: [householdId, input.id, dep],
    })),
  ]
  await db.batch(statements)
  return (await getProjects(db, householdId)).find((p) => p.id === input.id)!
}

/** Deletes a project. Its tasks stay, no longer part of any project. */
export async function deleteProject(db: Db, householdId: string, id: string) {
  await db.batch([
    { sql: 'update tasks set project_id = null where household_id = ? and project_id = ?', params: [householdId, id] },
    { sql: 'delete from house_project_dependencies where household_id = ? and (project_id = ? or depends_on_id = ?)', params: [householdId, id, id] },
    { sql: 'delete from house_projects where household_id = ? and id = ?', params: [householdId, id] },
  ])
}
