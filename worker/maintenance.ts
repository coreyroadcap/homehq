// Recurring maintenance: routines, their items and the service log. Each write is one atomic batch.
import {
  isCadence, isIntervalUnit, nextDueAfter, spreadDueDates, validDate,
  type CompletionInput, type GroupInput, type ItemInput, type MaintenanceData, type MaintenanceGroup,
  type MaintenanceItem, type MaintenanceLogEntry,
} from '../shared/maintenance'
import { addDays } from '../shared/tasks'
import { UserError, type Db, type Statement } from './store'

const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const st = (sql: string, ...params: Statement['params']): Statement => ({ sql, params })

type LogRow = MaintenanceLogEntry & { previous_next_due: string | null; previous_last_done: string | null }

export async function getMaintenance(db: Db, householdId: string): Promise<MaintenanceData> {
  const [groups, items, log] = await Promise.all([
    db.all<MaintenanceGroup>('select * from maintenance_groups where household_id = ? order by sort_order, created_at, id', householdId),
    db.all<MaintenanceItem>('select * from maintenance_items where household_id = ? order by sort_order, created_at, id', householdId),
    db.all<MaintenanceLogEntry>(
      `select id, household_id, item_id, done_on, notes, done_by_member_id, recorded_by, created_at
       from maintenance_log where household_id = ? order by done_on desc, created_at desc`, householdId),
  ])
  return { groups, items, log }
}

const record = (value: unknown, what: string) => {
  if (!value || typeof value !== 'object') throw new UserError(`Missing ${what}.`)
  return value as Record<string, unknown>
}
const id = (v: unknown, what: string) => {
  if (typeof v !== 'string' || !uuid.test(v)) throw new UserError(`Missing ${what}.`)
  return v
}
const notesOf = (v: unknown) => {
  const notes = typeof v === 'string' && v.trim() ? v.trim() : null
  if (notes && notes.length > 2000) throw new UserError('Keep notes under 2,000 characters.')
  return notes
}
const dateOrNull = (v: unknown, message: string) => {
  if (v === null || v === undefined || v === '') return null
  if (!validDate(v)) throw new UserError(message)
  return v
}

export function readGroupInput(value: unknown): GroupInput {
  const v = record(value, 'routine details')
  const title = typeof v.title === 'string' ? v.title.trim() : ''
  if (!title) throw new UserError('Give the routine a name.')
  if (title.length > 80) throw new UserError('Keep the name under 80 characters.')
  return { id: id(v.id, 'routine id'), title, notes: notesOf(v.notes) }
}

export function readItemInput(value: unknown): ItemInput {
  const v = record(value, 'item details')
  const title = typeof v.title === 'string' ? v.title.trim() : ''
  if (!title) throw new UserError('Give the item a name.')
  if (title.length > 120) throw new UserError('Keep the name under 120 characters.')
  const count = Number(v.interval_count)
  if (!Number.isInteger(count) || count < 1 || count > 365) throw new UserError('Repeat every 1 to 365.')
  if (!isIntervalUnit(v.interval_unit)) throw new UserError('Pick days, weeks or months.')
  if (!isCadence(v.cadence)) throw new UserError('Pick how the next date is counted.')
  return {
    id: id(v.id, 'item id'), group_id: id(v.group_id, 'routine'), title, notes: notesOf(v.notes),
    interval_count: count, interval_unit: v.interval_unit, cadence: v.cadence,
    next_due: dateOrNull(v.next_due, 'Enter a valid next due date.'),
    last_done: dateOrNull(v.last_done, 'Enter a valid last done date.'),
  }
}

export function readCompletion(value: unknown): CompletionInput {
  const v = record(value, 'what was done')
  const doneOn = dateOrNull(v.done_on, 'Enter the date it was done.')
  if (!doneOn) throw new UserError('Enter the date it was done.')
  const member = v.done_by_member_id
  if (member !== null && member !== undefined && member !== '' && typeof member !== 'string') throw new UserError('Pick who did it.')
  return {
    id: id(v.id, 'entry id'), item_id: id(v.item_id, 'item'), done_on: doneOn, notes: notesOf(v.notes),
    done_by_member_id: typeof member === 'string' && member ? member : null,
  }
}

/** 'YYYY-MM-DD' for `now` in the household's time zone. */
function dateInZone(now: Date, timeZone: string) {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}

async function householdToday(db: Db, householdId: string, now: Date) {
  const [row] = await db.all<{ time_zone: string }>('select time_zone from households where id = ?', householdId)
  if (!row) throw new UserError('Household not found.')
  return dateInZone(now, row.time_zone)
}

async function nextSort(db: Db, table: 'maintenance_groups' | 'maintenance_items', column: string, value: string) {
  const [row] = await db.all<{ n: number | null }>(`select max(sort_order) as n from ${table} where ${column} = ?`, value)
  return (row?.n ?? -1) + 1
}

export async function saveGroup(db: Db, householdId: string, input: GroupInput, now = new Date()) {
  const [existing] = await db.all<{ household_id: string }>('select household_id from maintenance_groups where id = ?', input.id)
  if (existing && existing.household_id !== householdId) throw new UserError('That routine belongs to another household.')
  const at = now.toISOString()
  const sort = existing ? 0 : await nextSort(db, 'maintenance_groups', 'household_id', householdId)
  await db.batch([st(
    `insert into maintenance_groups (id, household_id, title, notes, sort_order, created_at, updated_at) values (?, ?, ?, ?, ?, ?, ?)
     on conflict (id) do update set title = excluded.title, notes = excluded.notes, updated_at = excluded.updated_at
     where maintenance_groups.household_id = excluded.household_id`,
    input.id, householdId, input.title, input.notes, sort, at, at)])
}

/** Deletes a routine with its items and their history. */
export async function deleteGroup(db: Db, householdId: string, groupId: string) {
  await db.batch([
    st('delete from maintenance_log where household_id = ? and item_id in (select id from maintenance_items where group_id = ?)', householdId, groupId),
    st('delete from maintenance_items where household_id = ? and group_id = ?', householdId, groupId),
    st('delete from maintenance_groups where household_id = ? and id = ?', householdId, groupId),
  ])
}

export async function saveItem(db: Db, householdId: string, input: ItemInput, now = new Date()) {
  const [group] = await db.all('select 1 from maintenance_groups where household_id = ? and id = ?', householdId, input.group_id)
  if (!group) throw new UserError('That routine no longer exists.')
  const [existing] = await db.all<{ household_id: string }>('select household_id from maintenance_items where id = ?', input.id)
  if (existing && existing.household_id !== householdId) throw new UserError('That item belongs to another household.')
  const at = now.toISOString()
  const sort = existing ? 0 : await nextSort(db, 'maintenance_items', 'group_id', input.group_id)
  await db.batch([st(
    `insert into maintenance_items (id, household_id, group_id, title, notes, interval_count, interval_unit, cadence,
        next_due, last_done, sort_order, created_at, updated_at)
     values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     on conflict (id) do update set group_id = excluded.group_id, title = excluded.title, notes = excluded.notes,
       interval_count = excluded.interval_count, interval_unit = excluded.interval_unit, cadence = excluded.cadence,
       next_due = excluded.next_due, last_done = excluded.last_done, updated_at = excluded.updated_at
     where maintenance_items.household_id = excluded.household_id`,
    input.id, householdId, input.group_id, input.title, input.notes, input.interval_count, input.interval_unit,
    input.cadence, input.next_due, input.last_done, sort, at, at)])
}

export async function deleteItem(db: Db, householdId: string, itemId: string) {
  await db.batch([
    st('delete from maintenance_log where household_id = ? and item_id = ?', householdId, itemId),
    st('delete from maintenance_items where household_id = ? and id = ?', householdId, itemId),
  ])
}

/**
 * Records that an item was done and moves its next due date, in one batch.
 * An entry dated before the item's last recorded service is added to history without moving the schedule.
 */
export async function completeItem(db: Db, householdId: string, input: CompletionInput, email: string | null, now = new Date()) {
  const [item] = await db.all<MaintenanceItem>('select * from maintenance_items where household_id = ? and id = ?', householdId, input.item_id)
  if (!item) throw new UserError('That item no longer exists.')
  const today = await householdToday(db, householdId, now)
  if (input.done_on > addDays(today, 1)) throw new UserError('The date it was done can’t be in the future.')
  if (input.done_by_member_id) {
    const [member] = await db.all('select 1 from household_members where household_id = ? and id = ?', householdId, input.done_by_member_id)
    if (!member) throw new UserError('Pick someone from this household.')
  }
  const [duplicate] = await db.all('select 1 from maintenance_log where id = ?', input.id)
  if (duplicate) return // Already recorded (a repeated tap or retry).

  const moves = !item.last_done || input.done_on >= item.last_done
  const statements = [st(
    `insert into maintenance_log (id, household_id, item_id, done_on, notes, done_by_member_id, recorded_by,
       previous_next_due, previous_last_done, created_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    input.id, householdId, item.id, input.done_on, input.notes, input.done_by_member_id, email,
    item.next_due, item.last_done, now.toISOString())]
  if (moves) {
    statements.push(st('update maintenance_items set last_done = ?, next_due = ?, updated_at = ? where household_id = ? and id = ?',
      input.done_on, nextDueAfter(item, input.done_on), now.toISOString(), householdId, item.id))
  }
  await db.batch(statements)
}

/**
 * Removes a history entry. Removing the newest entry puts the item's dates back to what they were before it,
 * so an accidental check can be undone exactly. Removing an older entry hands its "before" dates to the next entry,
 * so later undos stay consistent.
 */
export async function deleteLogEntry(db: Db, householdId: string, entryId: string, now = new Date()) {
  const [entry] = await db.all<LogRow>('select * from maintenance_log where household_id = ? and id = ?', householdId, entryId)
  if (!entry) return
  const [later] = await db.all<{ id: string }>(
    `select id from maintenance_log where item_id = ? and (created_at > ? or (created_at = ? and id > ?))
     order by created_at, id limit 1`, entry.item_id, entry.created_at, entry.created_at, entry.id)
  const statements = [st('delete from maintenance_log where id = ?', entry.id)]
  if (later) {
    statements.push(st('update maintenance_log set previous_next_due = ?, previous_last_done = ? where id = ?',
      entry.previous_next_due, entry.previous_last_done, later.id))
  } else {
    statements.push(st('update maintenance_items set next_due = ?, last_done = ?, updated_at = ? where household_id = ? and id = ?',
      entry.previous_next_due, entry.previous_last_done, now.toISOString(), householdId, entry.item_id))
  }
  await db.batch(statements)
}

/** Staggers a routine's items across one interval starting on `start`, so they come due on different days. */
export async function spreadGroup(db: Db, householdId: string, groupId: string, start: unknown, now = new Date()) {
  if (!validDate(start)) throw new UserError('Pick a start date.')
  const items = await db.all<MaintenanceItem>(
    'select * from maintenance_items where household_id = ? and group_id = ? order by sort_order, created_at, id', householdId, groupId)
  const dates = spreadDueDates(items, start)
  await db.batch(items.map((item) => st('update maintenance_items set next_due = ?, updated_at = ? where id = ?',
    dates.get(item.id)!, now.toISOString(), item.id)))
}
