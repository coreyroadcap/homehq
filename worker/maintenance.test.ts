// Recurring maintenance, run against the real migrations on in-memory SQLite.
import { readdirSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { describe, expect, it } from 'vitest'
import {
  addReading, completeItem, deleteAsset, deleteGroup, deleteLogEntry, getMaintenance, readItemInput, readPartInput,
  readReadingInput, saveAsset, saveGroup, saveItem, savePart, spreadGroup,
} from './maintenance'
import type { Db, Value } from './store'
import {
  combinedState, currentMeter, meterMap, addMonths, dueInWeek, scheduleLabel, seasonalNext, dueState, dueThisWeek, nextDueAfter, spreadDueDates, type ItemInput,
} from '../shared/maintenance'

const dir = new URL('../migrations/', import.meta.url)
const files = readdirSync(dir).filter((n) => n.endsWith('.sql')).sort()

function sqliteDb(beforeMaintenance?: (raw: DatabaseSync) => void) {
  const raw = new DatabaseSync(':memory:')
  raw.exec('pragma foreign_keys = on')
  for (const file of files) {
    if (file.startsWith('0010') && beforeMaintenance) beforeMaintenance(raw)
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
const uid = (n: number) => `50000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const now = new Date('2026-12-13T15:00:00Z')

function withHome() {
  const ctx = sqliteDb()
  ctx.raw.exec(`insert into households (id, name, time_zone, created_at) values
    ('${home}', 'Fixture home', 'America/New_York', '2026-01-01T00:00:00Z'),
    ('${otherHome}', 'Other home', 'America/New_York', '2026-01-02T00:00:00Z')`)
  return ctx
}

const item = (n: number, extra: Partial<ItemInput> = {}): ItemInput => ({
  id: uid(n), group_id: uid(1), title: `Item ${n}`, notes: null, interval_count: 1, interval_unit: 'week',
  cadence: 'from_done', next_due: null, last_done: null, ...extra,
})

async function withRoutine() {
  const ctx = withHome()
  await saveGroup(ctx.db, home, { id: uid(1), title: 'Bathrooms', notes: null }, now)
  return ctx
}

const itemOf = async (db: Db, id: string) => (await getMaintenance(db, home)).items.find((i) => i.id === id)!

describe('due date rules', () => {
  it('adds months without running past the end of the month', () => {
    expect(addMonths('2026-11-01', 3)).toBe('2027-02-01')
    expect(addMonths('2026-11-30', 3)).toBe('2027-02-28')
    expect(addMonths('2027-12-15', 1)).toBe('2028-01-15')
  })

  it('counts from the day it was done by default', () => {
    const base = { interval_count: 1, interval_unit: 'week' as const, cadence: 'from_done' as const, next_due: '2026-12-14' }
    expect(nextDueAfter(base, '2026-12-17')).toBe('2026-12-24')
  })

  it('keeps a fixed schedule on its own rhythm, even when done late or early', () => {
    const base = { interval_count: 1, interval_unit: 'week' as const, cadence: 'fixed' as const, next_due: '2026-12-14' }
    expect(nextDueAfter(base, '2026-12-13')).toBe('2026-12-21')
    expect(nextDueAfter(base, '2026-12-17')).toBe('2026-12-21')
    expect(nextDueAfter(base, '2026-12-29')).toBe('2027-01-04')
  })

  it('knows overdue, today, heads-up and unscheduled', () => {
    const weekly = { interval_count: 1, interval_unit: 'week' as const }
    expect(dueState({ ...weekly, next_due: null }, '2026-12-13')).toBe('unscheduled')
    expect(dueState({ ...weekly, next_due: '2026-12-12' }, '2026-12-13')).toBe('overdue')
    expect(dueState({ ...weekly, next_due: '2026-12-13' }, '2026-12-13')).toBe('today')
    expect(dueState({ ...weekly, next_due: '2026-12-14' }, '2026-12-13')).toBe('soon')
    expect(dueState({ ...weekly, next_due: '2026-12-16' }, '2026-12-13')).toBe('later')
    expect(dueState({ interval_count: 3, interval_unit: 'month', next_due: '2026-12-20' }, '2026-12-13')).toBe('soon')
  })

  it('spreads a routine across one interval', () => {
    const items = [1, 2, 3].map((n) => ({ id: String(n), interval_count: 1, interval_unit: 'week' as const }))
    expect([...spreadDueDates(items, '2026-12-14').values()]).toEqual(['2026-12-14', '2026-12-16', '2026-12-18'])
  })

  it('lists what is due through Saturday, overdue first, and leaves unscheduled items out', () => {
    const list = [
      { ...item(1, { next_due: '2026-12-19' }), sort_order: 0 },
      { ...item(2, { next_due: '2026-12-10' }), sort_order: 1 },
      { ...item(3, { next_due: '2026-12-20' }), sort_order: 2 },
      { ...item(4), sort_order: 3 },
    ] as never
    expect(dueThisWeek(list, '2026-12-14').map((i) => i.id)).toEqual([uid(2), uid(1)])
    expect(dueInWeek(list, '2026-12-20', '2026-12-14').map((i) => i.id)).toEqual([uid(3)])
  })
})

describe('maintenance store', () => {
  it('seeds the HVAC filters and three bathrooms into an existing household', async () => {
    const { db } = sqliteDb((raw) => raw.exec(
      `insert into households (id, name, time_zone, created_at) values ('${home}', 'Fixture home', 'America/New_York', '2026-01-01T00:00:00Z')`))
    const data = await getMaintenance(db, home)
    expect(data.groups.map((g) => g.title)).toEqual(['HVAC', 'Bathrooms'])
    const filters = data.items.find((i) => i.title === 'Change air filters')!
    expect(filters).toMatchObject({ interval_count: 3, interval_unit: 'month', last_done: '2026-11-01', next_due: '2027-02-01' })
    const baths = data.items.filter((i) => i.group_id === data.groups[1].id)
    expect(baths).toHaveLength(3)
    expect(new Set(baths.map((b) => b.next_due)).size).toBe(3)
    expect(data.log).toHaveLength(1)
  })

  it('turns the seeded HVAC into an asset holding the filter item and its filters', async () => {
    const { db } = sqliteDb((raw) => raw.exec(
      `insert into households (id, name, time_zone, created_at) values ('${home}', 'Fixture home', 'America/New_York', '2026-01-01T00:00:00Z')`))
    const data = await getMaintenance(db, home)
    expect(data.assets.map((a) => a.name)).toEqual(['HVAC / heat pump'])
    expect(data.items.find((i) => i.title === 'Change air filters')!.asset_id).toBe(data.assets[0].id)
    expect(data.parts).toMatchObject([{ name: 'Air filters', readiness: 'not_sure' }])
  })

  it('seeds nothing when there is no household yet', async () => {
    const { db, raw } = sqliteDb()
    expect(raw.prepare('select count(*) as n from maintenance_items').get()).toEqual({ n: 0 })
    expect((await getMaintenance(db, home)).groups).toEqual([])
  })

  it('validates items', () => {
    expect(() => readItemInput({ ...item(2), title: ' ' })).toThrow('name')
    expect(() => readItemInput({ ...item(2), interval_count: 0 })).toThrow('1 to 365')
    expect(() => readItemInput({ ...item(2), interval_unit: 'year' })).toThrow('days, weeks or months')
    expect(() => readItemInput({ ...item(2), next_due: '2026-02-30' })).toThrow('next due')
  })

  it('completing moves the schedule, records who, and is not repeated by a retry', async () => {
    const { db } = await withRoutine()
    await saveItem(db, home, item(2, { next_due: '2026-12-14' }), now)
    const entry = { id: uid(10), item_id: uid(2), done_on: '2026-12-13', notes: null, done_by_member_id: null }
    await completeItem(db, home, entry, 'adult@example.com', now)
    await completeItem(db, home, entry, 'adult@example.com', now)
    expect(await itemOf(db, uid(2))).toMatchObject({ last_done: '2026-12-13', next_due: '2026-12-20' })
    const { log } = await getMaintenance(db, home)
    expect(log).toHaveLength(1)
    expect(log[0].recorded_by).toBe('adult@example.com')
  })

  it('an older, retrospective entry goes into history without moving the schedule', async () => {
    const { db } = await withRoutine()
    await saveItem(db, home, item(2, { next_due: '2026-12-20', last_done: '2026-12-13' }), now)
    await completeItem(db, home, { id: uid(10), item_id: uid(2), done_on: '2026-12-06', notes: 'Forgot to log', done_by_member_id: null }, null, now)
    expect(await itemOf(db, uid(2))).toMatchObject({ last_done: '2026-12-13', next_due: '2026-12-20' })
  })

  it('refuses a future date', async () => {
    const { db } = await withRoutine()
    await saveItem(db, home, item(2, { next_due: '2026-12-14' }), now)
    await expect(completeItem(db, home, { id: uid(10), item_id: uid(2), done_on: '2026-12-20', notes: null, done_by_member_id: null }, null, now))
      .rejects.toThrow('future')
  })

  it('undoing the newest entry restores the dates, and removing an older one keeps later undos right', async () => {
    const { db } = await withRoutine()
    await saveItem(db, home, item(2, { next_due: '2026-12-14' }), now)
    await completeItem(db, home, { id: uid(10), item_id: uid(2), done_on: '2026-12-06', notes: null, done_by_member_id: null }, null, new Date('2026-12-06T15:00:00Z'))
    await completeItem(db, home, { id: uid(11), item_id: uid(2), done_on: '2026-12-13', notes: null, done_by_member_id: null }, null, now)
    expect(await itemOf(db, uid(2))).toMatchObject({ last_done: '2026-12-13', next_due: '2026-12-20' })

    await deleteLogEntry(db, home, uid(11), now)
    expect(await itemOf(db, uid(2))).toMatchObject({ last_done: '2026-12-06', next_due: '2026-12-13' })

    await completeItem(db, home, { id: uid(12), item_id: uid(2), done_on: '2026-12-13', notes: null, done_by_member_id: null }, null, new Date('2026-12-13T16:00:00Z'))
    await deleteLogEntry(db, home, uid(10), now) // older entry
    await deleteLogEntry(db, home, uid(12), now) // now back to before anything was logged
    expect(await itemOf(db, uid(2))).toMatchObject({ last_done: null, next_due: '2026-12-14' })
  })

  it('spreads a routine and keeps households apart', async () => {
    const { db } = await withRoutine()
    for (const n of [2, 3, 4]) await saveItem(db, home, item(n, { next_due: '2026-12-14' }), now)
    await spreadGroup(db, home, uid(1), '2026-12-14', now)
    const { items } = await getMaintenance(db, home)
    expect(items.map((i) => i.next_due)).toEqual(['2026-12-14', '2026-12-16', '2026-12-18'])

    await expect(saveItem(db, otherHome, item(5), now)).rejects.toThrow('no longer exists')
    await expect(saveGroup(db, otherHome, { id: uid(1), title: 'Taken', notes: null }, now)).rejects.toThrow('another household')
  })

  it('deleting a routine removes its items and history', async () => {
    const { db, raw } = await withRoutine()
    await saveItem(db, home, item(2, { next_due: '2026-12-14' }), now)
    await completeItem(db, home, { id: uid(10), item_id: uid(2), done_on: '2026-12-13', notes: null, done_by_member_id: null }, null, now)
    await deleteGroup(db, home, uid(1))
    expect(raw.prepare('select count(*) as n from maintenance_log').get()).toEqual({ n: 0 })
    expect((await getMaintenance(db, home)).items).toEqual([])
  })
})

const asset = (n: number, extra: Record<string, unknown> = {}) => ({
  id: uid(n), name: `Asset ${n}`, category: 'vehicle' as const, location: null, make_model: null, serial: null, notes: null,
  meter_unit: 'miles' as const, ...extra,
})
const reading = (n: number, assetN: number, readOn: string, value: number, kind: 'reading' | 'usage' = 'reading') =>
  ({ id: uid(n), asset_id: uid(assetN), read_on: readOn, kind, value, notes: null })

describe('assets, meters and parts', () => {
  it('works out the current meter from readings and logged usage', () => {
    const rows = [
      { ...reading(1, 9, '2026-12-01', 100), created_at: 'a' },
      { ...reading(2, 9, '2026-12-05', 1.5, 'usage'), created_at: 'b' },
      { ...reading(3, 9, '2026-12-03', 2, 'usage'), created_at: 'c' },
    ] as never
    expect(currentMeter(rows, uid(9))).toBe(103.5)
    expect(currentMeter([], uid(9))).toBeNull()
  })

  it('validates readings and parts', () => {
    expect(() => readReadingInput({ ...reading(1, 9, '2026-12-01', -1) })).toThrow('number')
    expect(() => readReadingInput({ ...reading(1, 9, '2026-12-01', 0, 'usage') })).toThrow('used')
    expect(() => readPartInput({ id: uid(1), item_id: uid(2), name: 'Filter', spec: null, link: 'ftp://x', readiness: 'on_hand' })).toThrow('https')
    expect(() => readPartInput({ id: uid(1), item_id: uid(2), name: 'Filter', spec: null, link: null, readiness: 'maybe' })).toThrow('On hand')
  })

  it('a usage interval makes an item due by miles before its date (whichever first)', async () => {
    const { db } = await withRoutine()
    await saveAsset(db, home, asset(20), now)
    await addReading(db, home, reading(30, 20, '2026-12-01', 10_000), null, now)
    await saveItem(db, home, item(2, { interval_count: 6, interval_unit: 'month', next_due: '2027-05-01', asset_id: uid(20), usage_interval: 5000, last_done_meter: 9000 }), now)
    let data = await getMaintenance(db, home)
    expect(combinedState(data.items[0], '2026-12-13', meterMap(data).get(uid(20))!)).toBe('later')

    await addReading(db, home, reading(31, 20, '2026-12-12', 13_600), null, now)
    data = await getMaintenance(db, home)
    expect(combinedState(data.items[0], '2026-12-13', meterMap(data).get(uid(20))!)).toBe('soon')
    expect(dueInWeek(data.items, '2026-12-13', '2026-12-13', meterMap(data)).map((i) => i.id)).toEqual([uid(2)])

    await addReading(db, home, reading(32, 20, '2026-12-13', 14_100), null, now)
    data = await getMaintenance(db, home)
    expect(combinedState(data.items[0], '2026-12-13', meterMap(data).get(uid(20))!)).toBe('overdue')
  })

  it('no usage baseline means usage never makes it due', async () => {
    const { db } = await withRoutine()
    await saveAsset(db, home, asset(20), now)
    await addReading(db, home, reading(30, 20, '2026-12-01', 99_999), null, now)
    await saveItem(db, home, item(2, { asset_id: uid(20), usage_interval: 5000, last_done_meter: null }), now)
    const data = await getMaintenance(db, home)
    expect(combinedState(data.items[0], '2026-12-13', meterMap(data).get(uid(20))!)).toBe('unscheduled')
  })

  it('completing with a reading saves it on the asset, resets parts to Not sure, and undo removes it all', async () => {
    const { db } = await withRoutine()
    await saveAsset(db, home, asset(20), now)
    await saveItem(db, home, item(2, { next_due: '2026-12-14', asset_id: uid(20), usage_interval: 5000, last_done_meter: 9000 }), now)
    await savePart(db, home, { id: uid(40), item_id: uid(2), name: 'Oil filter', spec: 'PH7317', link: null, readiness: 'on_hand' }, now)
    await completeItem(db, home, { id: uid(10), item_id: uid(2), done_on: '2026-12-13', notes: null, done_by_member_id: null, meter_value: 14_000 }, null, now)
    let data = await getMaintenance(db, home)
    expect(data.items[0]).toMatchObject({ last_done_meter: 14_000, last_done: '2026-12-13' })
    expect(data.readings.map((r) => r.value)).toEqual([14_000])
    expect(data.parts[0].readiness).toBe('not_sure')
    expect(data.log[0].meter_value).toBe(14_000)

    await deleteLogEntry(db, home, uid(10), now)
    data = await getMaintenance(db, home)
    expect(data.items[0]).toMatchObject({ last_done_meter: 9000, last_done: null, next_due: '2026-12-14' })
    expect(data.readings).toEqual([])
  })

  it('completing without a reading uses the current meter', async () => {
    const { db } = await withRoutine()
    await saveAsset(db, home, asset(20, { meter_unit: 'hours', category: 'equipment' }), now)
    await addReading(db, home, reading(30, 20, '2026-12-01', 2.5, 'usage'), null, now)
    await addReading(db, home, reading(31, 20, '2026-12-08', 1, 'usage'), null, now)
    await saveItem(db, home, item(2, { asset_id: uid(20), usage_interval: 25, last_done_meter: 0 }), now)
    await completeItem(db, home, { id: uid(10), item_id: uid(2), done_on: '2026-12-13', notes: null, done_by_member_id: null }, null, now)
    expect((await getMaintenance(db, home)).items[0].last_done_meter).toBe(3.5)
  })

  it('refuses readings on an asset without a meter and keeps households apart', async () => {
    const { db } = await withRoutine()
    await saveAsset(db, home, asset(20, { meter_unit: null }), now)
    await expect(addReading(db, home, reading(30, 20, '2026-12-01', 5), null, now)).rejects.toThrow('meter')
    await expect(saveAsset(db, otherHome, asset(20), now)).rejects.toThrow('another household')
    await expect(saveItem(db, otherHome, item(5, { asset_id: uid(20) }), now)).rejects.toThrow()
  })

  it('deleting an asset keeps its maintenance items but unlinks them', async () => {
    const { db } = await withRoutine()
    await saveAsset(db, home, asset(20), now)
    await addReading(db, home, reading(30, 20, '2026-12-01', 100), null, now)
    await saveItem(db, home, item(2, { asset_id: uid(20), usage_interval: 5000, last_done_meter: 50 }), now)
    await deleteAsset(db, home, uid(20), now)
    const data = await getMaintenance(db, home)
    expect(data.items[0]).toMatchObject({ asset_id: null, usage_interval: null })
    expect(data.readings).toEqual([])
  })

  it('an older app version saving an item keeps its asset link', async () => {
    const { db } = await withRoutine()
    await saveAsset(db, home, asset(20), now)
    await saveItem(db, home, item(2, { asset_id: uid(20), usage_interval: 5000, last_done_meter: 50 }), now)
    const old = item(2, { title: 'Renamed' }) as Partial<ItemInput>
    delete old.asset_id; delete old.usage_interval; delete old.last_done_meter
    await saveItem(db, home, readItemInput(old), now)
    expect((await getMaintenance(db, home)).items[0]).toMatchObject({ title: 'Renamed', asset_id: uid(20), usage_interval: 5000 })
  })
})

describe('seasonal schedules', () => {
  it('finds the next chosen month, clamping the day and rolling into next year', () => {
    expect(seasonalNext([4, 10], 1, '2026-12-13')).toBe('2027-04-01')
    expect(seasonalNext([4, 10], 1, '2027-04-01')).toBe('2027-10-01')
    expect(seasonalNext([2], 31, '2027-01-15')).toBe('2027-02-28')
    expect(seasonalNext([2], 31, '2028-01-15')).toBe('2028-02-29')
  })

  it('done early or late, the next date skips the occurrence just done', () => {
    const base = { interval_count: 1, interval_unit: 'month' as const, cadence: 'from_done' as const, season_months: '4,10', season_day: 1 }
    expect(nextDueAfter({ ...base, next_due: '2027-10-01' }, '2027-09-25')).toBe('2028-04-01')
    expect(nextDueAfter({ ...base, next_due: '2027-10-01' }, '2027-10-20')).toBe('2028-04-01')
    expect(nextDueAfter({ ...base, next_due: null }, '2027-05-02')).toBe('2027-10-01')
  })

  it('labels the months and gives two weeks of notice', () => {
    expect(scheduleLabel({ interval_count: 1, interval_unit: 'month', season_months: '4,10', season_day: 1 })).toBe('Each Apr 1 and Oct 1')
    expect(scheduleLabel({ interval_count: 3, interval_unit: 'month', season_months: null })).toBe('Every 3 months')
    expect(dueState({ interval_count: 1, interval_unit: 'month', season_months: '4', next_due: '2027-03-25' }, '2027-03-13')).toBe('soon')
  })

  it('saves, validates and completes a seasonal item, and spreading leaves it alone', async () => {
    const { db } = await withRoutine()
    expect(() => readItemInput({ ...item(2), season_months: '13' })).toThrow('month')
    expect(() => readItemInput({ ...item(2), season_months: '4', season_day: 40 })).toThrow('day')
    await saveItem(db, home, readItemInput({ ...item(2, { next_due: '2027-04-01' }), season_months: '10,4', season_day: 1 }), now)
    await saveItem(db, home, item(3, { next_due: '2026-12-20' }), now)
    expect(await itemOf(db, uid(2))).toMatchObject({ season_months: '4,10', season_day: 1 })
    await completeItem(db, home, { id: uid(10), item_id: uid(2), done_on: '2026-12-13', notes: null, done_by_member_id: null }, null, now)
    expect((await itemOf(db, uid(2))).next_due).toBe('2027-10-01')
    await spreadGroup(db, home, uid(1), '2026-12-14', now)
    expect((await itemOf(db, uid(2))).next_due).toBe('2027-10-01')
    expect((await itemOf(db, uid(3))).next_due).toBe('2026-12-14')
    // Back to an interval schedule.
    await saveItem(db, home, readItemInput({ ...item(2, { next_due: '2027-01-01' }), season_months: null }), now)
    expect(await itemOf(db, uid(2))).toMatchObject({ season_months: null, season_day: null })
  })
})
