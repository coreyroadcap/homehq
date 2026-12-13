// HomeHQ data operations. Ported from the Phase 2 PostgreSQL functions.
// Each write gathers what it needs first, then applies all changes in one atomic batch.
import { Temporal } from '@js-temporal/polyfill'
import { tabCount, validTabs } from '../shared/nav'
import { normalizeRule, ruleOccursAt, RuleError, stopFromUntil } from '../shared/recurrence'
import type {
  CalendarEvent, CalendarEventRow, Device, EventInput, Household, Member, MemberDraft, Scope,
} from '../shared/schema'

export type Value = string | number | null
export interface Statement { sql: string; params: Value[] }
export interface Db {
  all<T>(sql: string, ...params: Value[]): Promise<T[]>
  batch(statements: Statement[]): Promise<void>
}

/** An error whose message is safe to show to the person using the app. */
export class UserError extends Error {}

const statement = (sql: string, ...params: Value[]): Statement => ({ sql, params })
const now = () => new Date().toISOString()
const bool = (value: unknown) => (value ? 1 : 0)
const blank = (value: string | null | undefined) => {
  const trimmed = value?.trim()
  return trimmed ? trimmed : null
}
const placeholders = (count: number) => Array.from({ length: count }, () => '?').join(', ')

async function first<T>(db: Db, sql: string, ...params: Value[]) {
  return (await db.all<T>(sql, ...params))[0] ?? null
}

export function isTimeZone(zone: unknown): zone is string {
  if (typeof zone !== 'string' || !zone) return false
  try {
    new Intl.DateTimeFormat('en', { timeZone: zone })
    return true
  } catch {
    return false
  }
}

/** Normalizes a wall-clock value to 'YYYY-MM-DDTHH:MM:SS'. */
export function wall(value: string) {
  try {
    return Temporal.PlainDateTime.from(value).toString({ smallestUnit: 'second' })
  } catch {
    throw new UserError('Enter a valid date and time.')
  }
}

/** Same rule as the browser: a skipped spring time moves forward and a repeated autumn time uses the later instant. */
function instant(wallTime: string, zone: string) {
  return Temporal.PlainDateTime.from(wallTime).toZonedDateTime(zone, { disambiguation: 'later' })
    .toInstant().toString()
}

const memberFlags = [
  'show_on_dashboard', 'allow_profile_switch', 'return_home_when_idle', 'enable_availability', 'enable_checkins',
  'enable_emotions', 'enable_stickers', 'enable_rocking_chair', 'active',
] as const

function toMember(row: Record<string, unknown>): Member {
  const member = { ...row } as Record<string, unknown>
  for (const flag of memberFlags) member[flag] = Boolean(row[flag])
  return member as unknown as Member
}

function toEvent(row: Record<string, unknown>): CalendarEventRow {
  const { recurrence_detail: detail, ...rest } = row
  const rule = row.recurrence_rule && detail ? `${row.recurrence_rule};${detail}` : row.recurrence_rule
  return { ...rest, all_day: Boolean(row.all_day), recurrence_rule: rule } as unknown as CalendarEventRow
}

/** Validates a repeat rule and splits it into the stored frequency and the extra parts. */
export function repeatRule(rule: string | null | undefined) {
  let text: string | null
  try {
    text = normalizeRule(rule)
  } catch (error) {
    if (error instanceof RuleError) throw new UserError(error.message)
    throw error
  }
  if (!text) return { rule: null, base: null, detail: null }
  const [base, ...detail] = text.split(';')
  return { rule: text, base, detail: detail.length ? detail.join(';') : null }
}

// Reads

export function getHousehold(db: Db) {
  return first<Household>(db, 'select * from households order by created_at, id limit 1')
}

export async function getMembers(db: Db, householdId: string) {
  const rows = await db.all<Record<string, unknown>>(
    'select * from household_members where household_id = ? order by sort_order, id', householdId)
  return rows.map(toMember)
}

export function getDevice(db: Db, householdId: string, deviceId: string) {
  return first<Device>(db, 'select * from devices where household_id = ? and id = ?', householdId, deviceId)
}

export async function getEvents(db: Db, householdId: string): Promise<CalendarEvent[]> {
  const [events, members, reminders, exceptions] = await Promise.all([
    db.all<Record<string, unknown>>('select * from calendar_events where household_id = ? order by id', householdId),
    db.all<{ event_id: string; member_id: string }>(
      'select event_id, member_id from calendar_event_members where household_id = ?', householdId),
    db.all<{ event_id: string; offset_minutes: number }>(
      'select event_id, offset_minutes from calendar_event_reminders where household_id = ?', householdId),
    db.all<{ event_id: string; original_start: string; override_event_id: string | null }>(
      'select event_id, original_start, override_event_id from calendar_event_exceptions where household_id = ?',
      householdId),
  ])
  const group = <T extends { event_id: string }>(rows: T[]) => {
    const map = new Map<string, T[]>()
    for (const row of rows) map.set(row.event_id, [...(map.get(row.event_id) ?? []), row])
    return map
  }
  const membersBy = group(members)
  const remindersBy = group(reminders)
  const exceptionsBy = group(exceptions)
  return events.map((row) => {
    const event = toEvent(row)
    const reminder = remindersBy.get(event.id)?.[0]
    return {
      ...event,
      members: (membersBy.get(event.id) ?? []).map(({ member_id }) => ({ member_id })),
      reminder: reminder ? { offset_minutes: reminder.offset_minutes } : null,
      exceptions: (exceptionsBy.get(event.id) ?? []).map(({ original_start, override_event_id }) => ({
        original_start, override_event_id,
      })),
    }
  })
}

// Household setup

export async function initializeHousehold(db: Db, name: string, timeZone: string, eventColor: string) {
  const existing = await getHousehold(db)
  if (existing) return existing.id
  if (!isTimeZone(timeZone)) throw new UserError('Choose a valid IANA time zone.')
  // A single conditional insert keeps two displays that start setup together on one household.
  await db.batch([statement(
    `insert into households(id, name, time_zone, event_color, created_at)
     select ?, ?, ?, ?, ? where not exists (select 1 from households)`,
    crypto.randomUUID(), name.trim(), timeZone, eventColor, now(),
  )])
  return (await getHousehold(db))!.id
}

async function requireHousehold(db: Db, householdId: string) {
  const household = await first<Household>(db, 'select * from households where id = ?', householdId)
  if (!household) throw new UserError('Household could not be found.')
  return household
}

export async function saveHouseholdDetails(db: Db, householdId: string, name: string, timeZone: string, eventColor: string) {
  if (!isTimeZone(timeZone)) throw new UserError('Choose a valid IANA time zone.')
  await requireHousehold(db, householdId)
  await db.batch([statement('update households set name = ?, time_zone = ?, event_color = ? where id = ?',
    name.trim(), timeZone, eventColor, householdId)])
}

export async function saveHouseholdMembers(db: Db, householdId: string, members: MemberDraft[]) {
  await requireHousehold(db, householdId)
  if (members.length) {
    const ids = members.map((member) => member.id)
    const foreign = await db.all(
      `select id from household_members where id in (${placeholders(ids.length)}) and household_id <> ?`,
      ...ids, householdId)
    if (foreign.length) throw new UserError('A member belongs to a different household.')
  }
  await db.batch(members.map((m) => statement(
    `insert into household_members (id, household_id, display_name, member_type, display_color, show_on_dashboard,
       allow_profile_switch, enable_availability, enable_checkins, enable_emotions, enable_stickers,
       enable_rocking_chair, rocking_chair_minutes, active, sort_order, return_home_when_idle)
     values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     on conflict (id) do update set display_name = excluded.display_name, member_type = excluded.member_type,
       display_color = excluded.display_color, show_on_dashboard = excluded.show_on_dashboard,
       allow_profile_switch = excluded.allow_profile_switch, enable_availability = excluded.enable_availability,
       enable_checkins = excluded.enable_checkins, enable_emotions = excluded.enable_emotions,
       enable_stickers = excluded.enable_stickers, enable_rocking_chair = excluded.enable_rocking_chair,
       rocking_chair_minutes = excluded.rocking_chair_minutes, active = excluded.active,
       sort_order = excluded.sort_order, return_home_when_idle = excluded.return_home_when_idle
     where household_members.household_id = excluded.household_id`,
    m.id, householdId, m.display_name.trim(), m.member_type, m.display_color, bool(m.show_on_dashboard),
    bool(m.allow_profile_switch), bool(m.enable_availability), bool(m.enable_checkins), bool(m.enable_emotions),
    bool(m.enable_stickers), bool(m.enable_rocking_chair), m.rocking_chair_minutes ?? null, bool(m.active),
    m.sort_order, bool(m.return_home_when_idle ?? true),
  )))
}

/** Saves the four bottom tabs a profile picked. */
export async function saveMemberTabs(db: Db, householdId: string, memberId: string, tabs: unknown) {
  const valid = validTabs(tabs)
  if (!valid) throw new UserError(`Choose ${tabCount} different pages for the tab bar.`)
  const member = await first(db, 'select 1 from household_members where id = ? and household_id = ?', memberId, householdId)
  if (!member) throw new UserError('Choose a member of this household.')
  await db.batch([statement('update household_members set tab_bar = ? where id = ? and household_id = ?',
    valid.join(','), memberId, householdId)])
}

export async function saveMemberIdle(db: Db, householdId: string, memberId: string, returnHome: unknown) {
  if (typeof returnHome !== 'boolean') throw new UserError('Choose whether this profile returns home when idle.')
  const member = await first(db, 'select 1 from household_members where id = ? and household_id = ?', memberId, householdId)
  if (!member) throw new UserError('Choose a member of this household.')
  await db.batch([statement('update household_members set return_home_when_idle = ? where id = ? and household_id = ?',
    returnHome ? 1 : 0, memberId, householdId)])
}

export async function advanceHouseholdSetup(db: Db, householdId: string, step: number) {
  if (!Number.isInteger(step) || step < 1 || step > 4) throw new UserError('Invalid household setup step.')
  await requireHousehold(db, householdId)
  await db.batch([statement('update households set setup_step = max(setup_step, ?) where id = ?', step, householdId)])
}

export async function saveDevice(db: Db, input: {
  id: string; householdId: string; name: string; behavior: string
  defaultMemberId?: string | null; activeMemberId?: string | null
}) {
  for (const profileId of [input.defaultMemberId, input.activeMemberId]) {
    if (!profileId) continue
    const member = await first(db,
      'select 1 from household_members where id = ? and household_id = ? and active = 1 and allow_profile_switch = 1',
      profileId, input.householdId)
    if (!member) throw new UserError('Choose an active, switchable profile in this household.')
  }
  const existing = await first<Device>(db, 'select household_id from devices where id = ?', input.id)
  if (existing && existing.household_id !== input.householdId) {
    throw new UserError('Device belongs to a different household.')
  }
  await db.batch([statement(
    `insert into devices(id, household_id, name, default_member_id, active_member_id, profile_behavior)
     values (?, ?, ?, ?, ?, ?)
     on conflict (id) do update set name = excluded.name, default_member_id = excluded.default_member_id,
       active_member_id = excluded.active_member_id, profile_behavior = excluded.profile_behavior`,
    input.id, input.householdId, input.name.trim(), input.defaultMemberId ?? null, input.activeMemberId ?? null,
    input.behavior,
  )])
}

// Calendar

/** Whether a wall-clock start is a scheduled occurrence of a recurring event. */
export function isOccurrence(event: CalendarEventRow, occurrence: string) {
  if (!event.recurrence_rule) return false
  if (occurrence < event.start_wall) return false
  if (event.recurrence_stop && occurrence >= event.recurrence_stop) return false
  if (occurrence.slice(11) !== event.start_wall.slice(11)) return false
  return ruleOccursAt(event.recurrence_rule, event.start_wall, occurrence)
}

async function getEvent(db: Db, householdId: string, eventId: string) {
  const row = await first<Record<string, unknown>>(db,
    'select * from calendar_events where id = ? and household_id = ?', eventId, householdId)
  return row ? toEvent(row) : null
}

async function writeEvent(
  db: Db, id: string, householdId: string, data: EventInput, stop: string | null, createdBy: string | null,
): Promise<Statement[]> {
  if (!isTimeZone(data.time_zone)) throw new UserError('Choose a valid event time zone.')
  if (!data.title?.trim()) throw new UserError('Enter a title for the event.')
  const owner = await first<{ household_id: string }>(db, 'select household_id from calendar_events where id = ?', id)
  if (owner && owner.household_id !== householdId) throw new UserError('The event belongs to a different household.')

  const start = wall(data.start_wall)
  const end = wall(data.end_wall)
  const allDay = Boolean(data.all_day)
  const repeat = repeatRule(data.recurrence_rule)
  const stamp = now()
  const memberIds = [...new Set(data.member_ids ?? [])]
  const statements = [
    statement(
      `insert into calendar_events(id, household_id, title, description, location, all_day, start_wall, end_wall,
         start_at, end_at, time_zone, color, recurrence_rule, recurrence_detail, recurrence_stop, created_by,
         created_at, updated_at)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       on conflict (id) do update set title = excluded.title, description = excluded.description,
         location = excluded.location, all_day = excluded.all_day, start_wall = excluded.start_wall,
         end_wall = excluded.end_wall, start_at = excluded.start_at, end_at = excluded.end_at,
         time_zone = excluded.time_zone, color = excluded.color, recurrence_rule = excluded.recurrence_rule,
         recurrence_detail = excluded.recurrence_detail, recurrence_stop = excluded.recurrence_stop, updated_at = excluded.updated_at`,
      id, householdId, data.title.trim(), blank(data.description), blank(data.location), bool(allDay), start, end,
      allDay ? null : instant(start, data.time_zone), allDay ? null : instant(end, data.time_zone),
      data.time_zone, blank(data.color), repeat.base, repeat.detail, repeat.rule ? stop : null, createdBy, stamp, stamp,
    ),
    statement('delete from calendar_event_members where event_id = ?', id),
    ...memberIds.map((memberId) => statement(
      'insert into calendar_event_members(household_id, event_id, member_id) values (?, ?, ?)',
      householdId, id, memberId)),
    statement('delete from calendar_event_reminders where event_id = ?', id),
  ]
  if (data.reminder_minutes !== null && data.reminder_minutes !== undefined) {
    statements.push(statement(
      'insert into calendar_event_reminders(household_id, event_id, offset_minutes) values (?, ?, ?)',
      householdId, id, data.reminder_minutes))
  }
  return statements
}

async function overrides(db: Db, eventId: string, condition: string, ...params: Value[]) {
  const rows = await db.all<{ override_event_id: string | null }>(
    `select override_event_id from calendar_event_exceptions where event_id = ? ${condition}`, eventId, ...params)
  return rows.flatMap((row) => (row.override_event_id ? [row.override_event_id] : []))
}

function deleteEvents(ids: string[]) {
  return ids.length ? [statement(`delete from calendar_events where id in (${placeholders(ids.length)})`, ...ids)] : []
}

export async function saveCalendarEvent(db: Db, input: {
  householdId: string; newId: string; data: EventInput; scope: Scope
  eventId?: string | null; occurrence?: string | null; createdBy?: string | null
}): Promise<string> {
  const { householdId, newId, data, scope } = input
  const createdBy = input.createdBy ?? null
  const start = wall(data.start_wall)
  const rule = repeatRule(data.recurrence_rule).rule
  // recurrence_until (inclusive last day) is only sent when the person sets it; otherwise the stop is kept.
  let chosenStop: string | null | undefined
  if (data.recurrence_until !== undefined) {
    const until = typeof data.recurrence_until === 'string' && data.recurrence_until ? wall(`${data.recurrence_until.slice(0, 10)}T00:00`).slice(0, 10) : null
    if (until && rule && until < start.slice(0, 10)) throw new UserError('Pick an end date for the repeat on or after the start.')
    chosenStop = until && rule ? stopFromUntil(until) : null
  }
  if (!input.eventId) {
    await db.batch(await writeEvent(db, newId, householdId, data, chosenStop ?? null, createdBy))
    return newId
  }

  const event = await getEvent(db, householdId, input.eventId)
  if (!event) throw new UserError('This event is no longer available.')
  const occurrence = input.occurrence ? wall(input.occurrence) : null

  if (scope === 'future' && event.recurrence_stop === occurrence && await getEvent(db, householdId, newId)) {
    return newId // The same split was already applied.
  }
  if ((scope === 'occurrence' || scope === 'future') && (!occurrence || !isOccurrence(event, occurrence))) {
    throw new UserError('This occurrence is no longer part of the series.')
  }

  if (scope === 'occurrence') {
    const existing = await first<{ override_event_id: string | null }>(db,
      'select override_event_id from calendar_event_exceptions where event_id = ? and original_start = ?',
      event.id, occurrence)
    const overrideId = existing?.override_event_id ?? newId
    await db.batch([
      ...await writeEvent(db, overrideId, householdId, { ...data, recurrence_rule: null }, null, createdBy),
      statement(
        `insert into calendar_event_exceptions(household_id, event_id, original_start, override_event_id)
         values (?, ?, ?, ?)
         on conflict (event_id, original_start) do update set override_event_id = excluded.override_event_id`,
        householdId, event.id, occurrence, overrideId),
    ])
    return overrideId
  }

  if (scope === 'future') {
    const stop = chosenStop !== undefined ? chosenStop
      : rule && event.recurrence_stop && event.recurrence_stop > start ? event.recurrence_stop : null
    const replaced = await overrides(db, event.id, 'and original_start = ?', occurrence)
    const keepExceptions = rule === event.recurrence_rule && start === occurrence && data.time_zone === event.time_zone
    await db.batch([
      ...await writeEvent(db, newId, householdId, data, stop, createdBy),
      statement('update calendar_events set recurrence_stop = ?, updated_at = ? where id = ?', occurrence, now(), event.id),
      statement('delete from calendar_event_exceptions where event_id = ? and original_start = ?', event.id, occurrence),
      ...deleteEvents(replaced),
      keepExceptions
        ? statement('update calendar_event_exceptions set event_id = ? where event_id = ? and original_start >= ?',
          newId, event.id, occurrence)
        // Keep individually edited events as standalone events if their anchors change.
        : statement('delete from calendar_event_exceptions where event_id = ? and original_start >= ?',
          event.id, occurrence),
    ])
    return newId
  }

  if (scope === 'series') {
    const anchorsChanged = start !== event.start_wall || rule !== event.recurrence_rule
      || data.time_zone !== event.time_zone
    const stop = chosenStop !== undefined ? chosenStop
      : rule && event.recurrence_stop && event.recurrence_stop >= start ? event.recurrence_stop : null
    await db.batch([
      ...(anchorsChanged ? [statement('delete from calendar_event_exceptions where event_id = ?', event.id)] : []),
      ...await writeEvent(db, event.id, householdId, data, stop, createdBy),
    ])
    return event.id
  }

  throw new UserError('Choose how much of the series to edit.')
}

export async function deleteCalendarEvent(db: Db, input: {
  householdId: string; eventId: string; scope: Scope; occurrence?: string | null
}) {
  const event = await getEvent(db, input.householdId, input.eventId)
  if (!event) return
  const occurrence = input.occurrence ? wall(input.occurrence) : null
  if (input.scope === 'future' && event.recurrence_stop === occurrence) return
  if ((input.scope === 'occurrence' || input.scope === 'future') && (!occurrence || !isOccurrence(event, occurrence))) {
    throw new UserError('This occurrence is no longer part of the series.')
  }

  switch (input.scope) {
    case 'occurrence': {
      const removed = await overrides(db, event.id, 'and original_start = ?', occurrence)
      await db.batch([
        statement('delete from calendar_event_exceptions where event_id = ? and original_start = ?', event.id, occurrence),
        ...deleteEvents(removed),
        statement('insert into calendar_event_exceptions(household_id, event_id, original_start) values (?, ?, ?)',
          input.householdId, event.id, occurrence),
      ])
      return
    }
    case 'future': {
      const removed = await overrides(db, event.id, 'and original_start >= ?', occurrence)
      await db.batch([
        statement('delete from calendar_event_exceptions where event_id = ? and original_start >= ?', event.id, occurrence),
        ...deleteEvents(removed),
        statement('update calendar_events set recurrence_stop = ?, updated_at = ? where id = ?', occurrence, now(), event.id),
      ])
      return
    }
    case 'series': {
      const removed = await overrides(db, event.id, '')
      await db.batch([
        statement('delete from calendar_event_exceptions where event_id = ?', event.id),
        ...deleteEvents(removed),
        statement('delete from calendar_events where id = ?', event.id),
      ])
      return
    }
    default:
      throw new UserError('Choose how much of the series to delete.')
  }
}
