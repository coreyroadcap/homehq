// House projects, run against the real migrations on in-memory SQLite.
import { readdirSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { describe, expect, it } from 'vitest'
import { deleteProject, getProjects, readProjectInput, saveProject } from './projects'
import type { Db, Value } from './store'
import { parseTarget, targetLabel, targetSeason, targetSortKey, seasonLabel } from '../shared/projects'

const dir = new URL('../migrations/', import.meta.url)
const files = readdirSync(dir).filter((n) => n.endsWith('.sql')).sort()

function sqliteDb(beforeProjects?: (raw: DatabaseSync) => void) {
  const raw = new DatabaseSync(':memory:')
  raw.exec('pragma foreign_keys = on')
  for (const file of files) {
    if (file.startsWith('0004') && beforeProjects) beforeProjects(raw)
    raw.exec(readFileSync(new URL(file, dir), 'utf8'))
  }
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
  return { db, raw }
}

const home = '10000000-0000-4000-8000-000000000001'
const otherHome = '10000000-0000-4000-8000-000000000002'
const id = (n: number) => `40000000-0000-4000-8000-${String(n).padStart(12, '0')}`

function withHomes() {
  const ctx = sqliteDb()
  ctx.raw.exec(`insert into households (id, name, time_zone, created_at) values
    ('${home}', 'Fixture home', 'America/New_York', '2026-01-01T00:00:00Z'),
    ('${otherHome}', 'Other home', 'America/New_York', '2026-01-02T00:00:00Z')`)
  return ctx
}

const project = (n: number, extra: Partial<ReturnType<typeof readProjectInput>> = {}) => ({
  id: id(n), title: `Project ${n}`, priority: 'must' as const, status: 'not_started' as const,
  target: null, notes: null, depends_on: [] as string[], ...extra,
})

describe('house projects', () => {
  it('seeds the starter list with its order only when a household exists', async () => {
    const empty = sqliteDb()
    expect(empty.raw.prepare('select count(*) as n from house_projects').get()).toEqual({ n: 0 })

    const seeded = sqliteDb((raw) => raw.exec(`insert into households (id, name, time_zone, created_at)
      values ('${home}', 'Fixture home', 'America/New_York', '2026-01-01T00:00:00Z')`))
    const projects = await getProjects(seeded.db, home)
    expect(projects).toHaveLength(9)
    const byTitle = new Map(projects.map((p) => [p.title, p]))
    expect(byTitle.get('Floors')!.depends_on).toEqual([byTitle.get('Vanity in the half bath')!.id])
    expect(byTitle.get('Kitchen remodel')!.depends_on).toEqual([byTitle.get('Kitchen designer meeting')!.id])
    expect(projects.filter((p) => p.priority === 'optional').map((p) => p.title).sort())
      .toEqual(['Kitchen remodel', 'Master bath remodel'])
  })

  it('saves, updates and records completion once', async () => {
    const { db } = withHomes()
    await saveProject(db, home, project(1, { target: '2027-spring' }), 'a@example.com')
    let saved = await saveProject(db, home, readProjectInput(project(1, { status: 'done', notes: ' Done early ' })), 'b@example.com')
    expect(saved).toMatchObject({ status: 'done', notes: 'Done early', target: null, updated_by: 'b@example.com' })
    const completedAt = saved.completed_at
    expect(completedAt).toBeTruthy()
    saved = await saveProject(db, home, project(1, { status: 'done', title: 'Renamed' }), null)
    expect(saved.completed_at).toBe(completedAt)
    saved = await saveProject(db, home, project(1, { status: 'in_progress' }), null)
    expect(saved.completed_at).toBeNull()
  })

  it('rejects dependency loops and unknown projects', async () => {
    const { db } = withHomes()
    await saveProject(db, home, project(1), null)
    await saveProject(db, home, project(2, { depends_on: [id(1)] }), null)
    await saveProject(db, home, project(3, { depends_on: [id(2)] }), null)
    await expect(saveProject(db, home, project(1, { depends_on: [id(3)] }), null)).rejects.toThrow(/loop/)
    await expect(saveProject(db, home, project(1, { depends_on: [id(1)] }), null)).rejects.toThrow(/loop/)
    await expect(saveProject(db, home, project(4, { depends_on: [id(9)] }), null)).rejects.toThrow(/no longer exists/)
    expect((await getProjects(db, home)).find((p) => p.id === id(1))!.depends_on).toEqual([])
  })

  it('keeps households apart', async () => {
    const { db } = withHomes()
    await saveProject(db, otherHome, project(1), null)
    await expect(saveProject(db, home, project(1), null)).rejects.toThrow(/another household/)
    await expect(saveProject(db, home, project(2, { depends_on: [id(1)] }), null)).rejects.toThrow(/no longer exists/)
    await deleteProject(db, home, id(1))
    expect(await getProjects(db, otherHome)).toHaveLength(1)
  })

  it('deleting a project removes it from what others wait on', async () => {
    const { db } = withHomes()
    await saveProject(db, home, project(1), null)
    await saveProject(db, home, project(2, { depends_on: [id(1)] }), null)
    await deleteProject(db, home, id(1))
    expect(await getProjects(db, home)).toMatchObject([{ id: id(2), depends_on: [] }])
  })

  it('validates input', () => {
    expect(() => readProjectInput({ ...project(1), title: ' ' })).toThrow(/name/)
    expect(() => readProjectInput({ ...project(1), priority: 'urgent' })).toThrow(/priority/)
    expect(() => readProjectInput({ ...project(1), target: '2027-02-30' })).toThrow(/target/)
    expect(() => readProjectInput({ ...project(1), target: '2027-autumn' })).toThrow(/target/)
    expect(readProjectInput({ ...project(1), depends_on: [id(2), id(2)] }).depends_on).toEqual([id(2)])
  })
})

describe('project targets', () => {
  it('puts January and February in the previous winter', () => {
    expect(targetSeason(parseTarget('2027-01-15')!)).toEqual({ year: 2026, season: 'winter' })
    expect(targetSeason(parseTarget('2026-12-01')!)).toEqual({ year: 2026, season: 'winter' })
    expect(targetSeason(parseTarget('2027-05-31')!)).toEqual({ year: 2027, season: 'spring' })
    expect(seasonLabel({ year: 2026, season: 'winter' })).toBe('Winter 2026–27')
    expect(targetLabel('2027-04-10')).toBe('Apr 10, 2027')
  })

  it('sorts seasons before dates inside them and undated last', () => {
    const sorted = ['2027-04-10', null, '2027-spring', '2026-winter', '2027-03-01'].sort((a, b) =>
      targetSortKey(a).localeCompare(targetSortKey(b)))
    expect(sorted).toEqual(['2026-winter', '2027-spring', '2027-03-01', '2027-04-10', null])
  })
})
