// Runs the Worker data layer against the real D1 migrations on an in-memory SQLite database.
import { readdirSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { beforeAll, describe, expect, it } from 'vitest'
import type { EventInput, MemberDraft } from '../shared/schema'
import {
  deleteCalendarEvent, getEvents, initializeHousehold, saveCalendarEvent, saveDevice, saveHouseholdMembers,
  saveMemberIdle, saveMemberTabs, type Db, type Value,
} from './store'

const migrations = new URL('../migrations/', import.meta.url)

function sqliteDb(): { db: Db; raw: DatabaseSync } {
  const raw = new DatabaseSync(':memory:')
  raw.exec('pragma foreign_keys = on')
  for (const file of readdirSync(migrations).filter((name) => name.endsWith('.sql')).sort()) {
    raw.exec(readFileSync(new URL(file, migrations), 'utf8'))
  }
  const db: Db = {
    async all<T>(sql: string, ...params: Value[]) {
      return raw.prepare(sql).all(...params) as T[]
    },
    async batch(statements) {
      // D1 runs a batch as one transaction; mirror that so failures roll back.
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
const child = '20000000-0000-4000-8000-000000000001'
const otherMember = '20000000-0000-4000-8000-000000000002'
const weekly = '30000000-0000-4000-8000-000000000001'
const moved = '30000000-0000-4000-8000-000000000003'
const future = '30000000-0000-4000-8000-000000000004'
const allDay = '30000000-0000-4000-8000-000000000005'

const hiddenChild: MemberDraft = {
  id: child, display_name: 'Fixture child', display_color: '#112233', member_type: 'child',
  show_on_dashboard: false, allow_profile_switch: false, return_home_when_idle: true, tab_bar: null, active: true, enable_availability: false,
  enable_checkins: false, enable_emotions: false, enable_stickers: false, enable_rocking_chair: false,
  rocking_chair_minutes: null, sort_order: 0,
}

const eventData = (title: string, start: string, end: string, rule: string | null, member: string): EventInput => ({
  title, start_wall: start, end_wall: end, time_zone: 'America/New_York', all_day: false,
  recurrence_rule: rule, member_ids: [member],
})

describe('household and calendar store', () => {
  const { db, raw } = sqliteDb()
  const count = (sql: string, ...params: Value[]) => (raw.prepare(sql).get(...params) as { n: number }).n
  const value = (sql: string, ...params: Value[]) => Object.values(raw.prepare(sql).get(...params) ?? {})[0]

  beforeAll(() => {
    raw.prepare(`insert into households(id, name, time_zone, created_at) values (?, 'Fixture home', 'America/New_York', '2026-01-01T00:00:00Z'),
      (?, 'Another fixture home', 'UTC', '2026-01-02T00:00:00Z')`).run(home, otherHome)
    raw.prepare(`insert into household_members(id, household_id, display_name, display_color, member_type)
      values (?, ?, 'Another fixture member', '#112233', 'adult')`).run(otherMember, otherHome)
  })

  it('reuses the existing household when setup repeats', async () => {
    const first = await initializeHousehold(db, 'Fixture bootstrap', 'UTC', '#112233')
    expect(await initializeHousehold(db, 'Fixture repeated bootstrap', 'UTC', '#112233')).toBe(first)
    expect(count('select count(*) n from households')).toBe(2)
  })

  it('saves a hidden child once, even when retried', async () => {
    await saveHouseholdMembers(db, home, [hiddenChild])
    await saveHouseholdMembers(db, home, [hiddenChild])
    expect(count('select count(*) n from household_members where id = ?', child)).toBe(1)
    expect(value('select show_on_dashboard from household_members where id = ?', child)).toBe(0)
  })

  it('saves whether a profile returns home when idle, on by default', async () => {
    expect(value('select return_home_when_idle from household_members where id = ?', otherMember)).toBe(1)
    await saveHouseholdMembers(db, home, [{ ...hiddenChild, return_home_when_idle: false }])
    expect(value('select return_home_when_idle from household_members where id = ?', child)).toBe(0)
    await saveHouseholdMembers(db, home, [hiddenChild])
    expect(value('select return_home_when_idle from household_members where id = ?', child)).toBe(1)
  })

  it('saves each profile’s bottom tabs, kept when the members list is saved again', async () => {
    expect(value('select tab_bar from household_members where id = ?', child)).toBe(null)
    await saveMemberTabs(db, home, child, ['calendar', 'home', 'projects', 'tasks'])
    expect(value('select tab_bar from household_members where id = ?', child)).toBe('calendar,home,projects,tasks')
    await saveHouseholdMembers(db, home, [hiddenChild])
    expect(value('select tab_bar from household_members where id = ?', child)).toBe('calendar,home,projects,tasks')
    await expect(saveMemberTabs(db, home, child, ['home', 'home', 'tasks', 'weather'])).rejects.toThrow('4 different pages')
    await expect(saveMemberTabs(db, home, child, ['home', 'tasks', 'weather'])).rejects.toThrow('4 different pages')
    await expect(saveMemberTabs(db, home, child, ['home', 'tasks', 'weather', 'bogus'])).rejects.toThrow('4 different pages')
    await expect(saveMemberTabs(db, otherHome, child, ['home', 'calendar', 'tasks', 'weather']))
      .rejects.toThrow()
  })

  it('saves whether a profile returns home when idle', async () => {
    await saveMemberIdle(db, home, child, false)
    expect(value('select return_home_when_idle from household_members where id = ?', child)).toBe(0)
    await saveMemberIdle(db, home, child, true)
    expect(value('select return_home_when_idle from household_members where id = ?', child)).toBe(1)
    await expect(saveMemberIdle(db, home, child, 'no')).rejects.toThrow('returns home when idle')
    await expect(saveMemberIdle(db, otherHome, child, false)).rejects.toThrow()
  })

  it('rejects a member that belongs to another household', async () => {
    await expect(saveHouseholdMembers(db, home, [{ ...hiddenChild, id: otherMember }]))
      .rejects.toThrow('A member belongs to a different household.')
  })

  it('keeps hidden, non-switchable members off device profiles', async () => {
    await expect(saveDevice(db, {
      id: '50000000-0000-4000-8000-000000000001', householdId: home, name: 'Fixture browser',
      behavior: 'remember_last', defaultMemberId: child,
    })).rejects.toThrow('Choose an active, switchable profile in this household.')
  })

  it('saves a weekly event with a hidden member, no default reminder and the right instant', async () => {
    expect(await saveCalendarEvent(db, {
      householdId: home, newId: weekly, scope: 'series',
      data: eventData('Weekly fixture', '2026-03-01T09:30', '2026-03-01T10:30', 'FREQ=WEEKLY', child),
    })).toBe(weekly)
    expect(count('select count(*) n from calendar_event_reminders where event_id = ?', weekly)).toBe(0)
    expect(value('select start_at from calendar_events where id = ?', weekly)).toBe('2026-03-01T14:30:00Z')
  })

  it('rejects cross-household members and rolls back the event', async () => {
    await expect(saveCalendarEvent(db, {
      householdId: home, newId: '30000000-0000-4000-8000-000000000002', scope: 'series',
      data: eventData('Invalid fixture', '2026-03-01T09:30', '2026-03-01T10:30', null, otherMember),
    })).rejects.toThrow()
    expect(count('select count(*) n from calendar_events where id = ?', '30000000-0000-4000-8000-000000000002')).toBe(0)
  })

  it('moves one occurrence across the DST change without starting a new series', async () => {
    expect(await saveCalendarEvent(db, {
      householdId: home, newId: moved, scope: 'occurrence', eventId: weekly, occurrence: '2026-03-08T09:30',
      data: eventData('Moved fixture', '2026-03-09T11:00', '2026-03-09T12:00', 'FREQ=WEEKLY', child),
    })).toBe(moved)
    expect(value('select recurrence_rule from calendar_events where id = ?', moved)).toBeNull()
    expect(value('select start_at from calendar_events where id = ?', moved)).toBe('2026-03-09T15:00:00Z')
  })

  it('stores richer repeat rules beside the plain frequency and reads them back whole', async () => {
    const recycling = '30000000-0000-4000-8000-000000000010'
    await saveCalendarEvent(db, {
      householdId: home, newId: recycling, scope: 'series',
      data: { ...eventData('Recycling fixture', '2026-12-12T07:00', '2026-12-12T07:30', 'FREQ=WEEKLY;INTERVAL=2', child),
        recurrence_until: '2027-06-12' },
    })
    expect(value('select recurrence_rule from calendar_events where id = ?', recycling)).toBe('FREQ=WEEKLY')
    expect(value('select recurrence_detail from calendar_events where id = ?', recycling)).toBe('INTERVAL=2;WKST=SU')
    expect(value('select recurrence_stop from calendar_events where id = ?', recycling)).toBe('2027-06-13T00:00:00')
    const saved = (await getEvents(db, home)).find(({ id }) => id === recycling)
    expect(saved?.recurrence_rule).toBe('FREQ=WEEKLY;INTERVAL=2;WKST=SU')
    expect(saved).not.toHaveProperty('recurrence_detail')
    // Only real occurrences (every other Saturday) can be edited one at a time.
    await expect(saveCalendarEvent(db, {
      householdId: home, newId: '30000000-0000-4000-8000-000000000011', scope: 'occurrence', eventId: recycling,
      occurrence: '2026-12-19T07:00', data: eventData('Skip fixture', '2026-12-19T07:00', '2026-12-19T07:30', null, child),
    })).rejects.toThrow('no longer part of the series')
    await saveCalendarEvent(db, {
      householdId: home, newId: recycling, scope: 'series', eventId: recycling,
      data: { ...eventData('Recycling fixture', '2026-12-12T07:00', '2026-12-12T07:30', 'FREQ=WEEKLY', child),
        recurrence_until: null },
    })
    expect(value('select recurrence_detail from calendar_events where id = ?', recycling)).toBeNull()
    expect(value('select recurrence_stop from calendar_events where id = ?', recycling)).toBeNull()
  })

  it('rejects unsupported repeat rules and an until before the start', async () => {
    const id = '30000000-0000-4000-8000-000000000012'
    await expect(saveCalendarEvent(db, {
      householdId: home, newId: id, scope: 'series',
      data: eventData('Bad fixture', '2026-12-12T07:00', '2026-12-12T07:30', 'FREQ=HOURLY', child),
    })).rejects.toThrow('Choose how often')
    await expect(saveCalendarEvent(db, {
      householdId: home, newId: id, scope: 'series',
      data: { ...eventData('Bad fixture', '2026-12-12T07:00', '2026-12-12T07:30', 'FREQ=DAILY', child), recurrence_until: '2026-12-01' },
    })).rejects.toThrow('on or after the start')
  })

  it('splits the series for a future edit, and a retry is harmless', async () => {
    const save = () => saveCalendarEvent(db, {
      householdId: home, newId: future, scope: 'future', eventId: weekly, occurrence: '2026-03-08T09:30',
      data: eventData('Future fixture', '2026-03-08T09:30', '2026-03-08T10:30', 'FREQ=WEEKLY', child),
    })
    expect(await save()).toBe(future)
    expect(count('select count(*) n from calendar_events where id = ?', moved)).toBe(0)
    expect(value('select recurrence_stop from calendar_events where id = ?', weekly)).toBe('2026-03-08T09:30:00')
    expect(await save()).toBe(future)
  })

  it('keeps all-day end dates exclusive and saves explicit reminders', async () => {
    expect(await saveCalendarEvent(db, {
      householdId: home, newId: allDay, scope: 'series',
      data: {
        title: 'All-day fixture', all_day: true, time_zone: 'America/New_York',
        start_wall: '2026-03-08T00:00', end_wall: '2026-03-09T00:00', reminder_minutes: 10,
      },
    })).toBe(allDay)
    expect(value('select end_date from calendar_events where id = ?', allDay)).toBe('2026-03-09')
    expect(value('select start_at from calendar_events where id = ?', allDay)).toBeNull()
    expect(value('select offset_minutes from calendar_event_reminders where event_id = ?', allDay)).toBe(10)
  })

  it('cancels a real occurrence, refuses a made-up one, and deletes a whole series', async () => {
    await expect(deleteCalendarEvent(db, { householdId: home, eventId: future, scope: 'occurrence', occurrence: '2026-03-09T09:30' }))
      .rejects.toThrow('This occurrence is no longer part of the series.')
    await deleteCalendarEvent(db, { householdId: home, eventId: future, scope: 'occurrence', occurrence: '2026-03-15T09:30' })
    expect(count('select count(*) n from calendar_event_exceptions where event_id = ? and override_event_id is null', future)).toBe(1)
    await deleteCalendarEvent(db, { householdId: home, eventId: future, scope: 'series' })
    expect(count('select count(*) n from calendar_event_exceptions where event_id = ?', future)).toBe(0)
    expect(count('select count(*) n from calendar_events where id = ?', future)).toBe(0)
  })

  it('returns events in the shape the app expects', async () => {
    const events = await getEvents(db, home)
    const event = events.find((item) => item.id === weekly)!
    expect(event.all_day).toBe(false)
    expect(event.members).toEqual([{ member_id: child }])
    expect(event.reminder).toBeNull()
    expect(events.find((item) => item.id === allDay)!.reminder).toEqual({ offset_minutes: 10 })
  })
})
