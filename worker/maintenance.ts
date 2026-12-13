// Recurring maintenance: routines, their items and the service log. Each write is one atomic batch.
import {
  currentMeter, formatMonths, parseMonths, isAssetCategory, isCadence, isIntervalUnit, isMeterUnit, isReadiness, nextDueAfter, spreadDueDates, validDate,
  type Asset, type AssetInput, type CompletionInput, type GroupInput, type ItemInput, type MaintenanceData, type MaintenanceGroup,
  type MaintenanceItem, type MaintenanceLogEntry, type MaintenancePart, type MeterReading, type PartInput, type ReadingInput,
} from '../shared/maintenance'
import { addDays } from '../shared/tasks'
import { UserError, type Db, type Statement } from './store'

const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const st = (sql: string, ...params: Statement['params']): Statement => ({ sql, params })

type LogRow = MaintenanceLogEntry & {
  previous_next_due: string | null; previous_last_done: string | null; previous_last_done_meter: number | null; meter_reading_id: string | null
}

export async function getMaintenance(db: Db, householdId: string): Promise<MaintenanceData> {
  const [groups, items, log, assets, readings, parts] = await Promise.all([
    db.all<MaintenanceGroup>('select * from maintenance_groups where household_id = ? order by sort_order, created_at, id', householdId),
    db.all<MaintenanceItem>('select * from maintenance_items where household_id = ? order by sort_order, created_at, id', householdId),
    db.all<MaintenanceLogEntry>(
      `select id, household_id, item_id, done_on, notes, done_by_member_id, recorded_by, meter_value, created_at
       from maintenance_log where household_id = ? order by done_on desc, created_at desc`, householdId),
    db.all<Asset>('select * from assets where household_id = ? order by sort_order, created_at, id', householdId),
    db.all<MeterReading>('select * from meter_readings where household_id = ? order by read_on desc, created_at desc', householdId),
    db.all<MaintenancePart>('select * from maintenance_parts where household_id = ? order by sort_order, created_at, id', householdId),
  ])
  return { groups, items, log, assets, readings, parts }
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
const textOrNull = (v: unknown, max: number, what: string) => {
  const value = typeof v === 'string' && v.trim() ? v.trim() : null
  if (value && value.length > max) throw new UserError(`Keep ${what} under ${max} characters.`)
  return value
}
const numberOrNull = (v: unknown, message: string) => {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  if (!Number.isFinite(n) || n < 0 || n >= 10_000_000) throw new UserError(message)
  return n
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
    ...('asset_id' in v ? { asset_id: v.asset_id ? id(v.asset_id, 'asset') : null } : {}),
    ...('usage_interval' in v ? { usage_interval: numberOrNull(v.usage_interval, 'Enter how many miles or hours between services.') || null } : {}),
    ...('last_done_meter' in v ? { last_done_meter: numberOrNull(v.last_done_meter, 'Enter a valid meter reading.') } : {}),
    ...readSeason(v),
  }
}

/** Seasonal fields, only when sent: months as '4,10' (empty or null = interval schedule) and a day of the month. */
function readSeason(v: Record<string, unknown>): Pick<ItemInput, 'season_months' | 'season_day'> {
  if (!('season_months' in v)) return {}
  const raw = v.season_months
  if (raw === null || raw === undefined || raw === '') return { season_months: null, season_day: null }
  const months = typeof raw === 'string' ? parseMonths(raw) : Array.isArray(raw) ? parseMonths(raw.join(',')) : []
  if (!months.length) throw new UserError('Pick at least one month.')
  const day = v.season_day === null || v.season_day === undefined || v.season_day === '' ? 1 : Number(v.season_day)
  if (!Number.isInteger(day) || day < 1 || day > 31) throw new UserError('Pick a day from 1 to 31.')
  return { season_months: formatMonths(months), season_day: day }
}

export function readAssetInput(value: unknown): AssetInput {
  const v = record(value, 'asset details')
  const name = typeof v.name === 'string' ? v.name.trim() : ''
  if (!name) throw new UserError('Give it a name.')
  if (name.length > 80) throw new UserError('Keep the name under 80 characters.')
  if (!isAssetCategory(v.category)) throw new UserError('Pick a kind.')
  const meter = v.meter_unit === null || v.meter_unit === undefined || v.meter_unit === '' ? null : v.meter_unit
  if (meter !== null && !isMeterUnit(meter)) throw new UserError('Pick miles, kilometers or hours.')
  return {
    id: id(v.id, 'asset id'), name, category: v.category, meter_unit: meter,
    location: textOrNull(v.location, 80, 'the location'), make_model: textOrNull(v.make_model, 120, 'make and model'),
    serial: textOrNull(v.serial, 80, 'the serial number'), notes: textOrNull(v.notes, 4000, 'notes'),
  }
}

export function readReadingInput(value: unknown): ReadingInput {
  const v = record(value, 'the reading')
  const readOn = dateOrNull(v.read_on, 'Enter the date.')
  if (!readOn) throw new UserError('Enter the date.')
  if (v.kind !== 'reading' && v.kind !== 'usage') throw new UserError('Pick a reading or usage.')
  const amount = numberOrNull(v.value, 'Enter a number.')
  if (amount === null) throw new UserError('Enter a number.')
  if (v.kind === 'usage' && amount === 0) throw new UserError('Enter how much was used.')
  return { id: id(v.id, 'reading id'), asset_id: id(v.asset_id, 'asset'), read_on: readOn, kind: v.kind, value: amount, notes: textOrNull(v.notes, 500, 'notes') }
}

export function readPartInput(value: unknown): PartInput {
  const v = record(value, 'part details')
  const name = typeof v.name === 'string' ? v.name.trim() : ''
  if (!name) throw new UserError('Name the part.')
  if (name.length > 120) throw new UserError('Keep the name under 120 characters.')
  const link = textOrNull(v.link, 500, 'the link')
  if (link && !/^https?:\/\//i.test(link)) throw new UserError('Links start with https://')
  if (!isReadiness(v.readiness)) throw new UserError('Pick On hand, Need to buy or Not sure.')
  return { id: id(v.id, 'part id'), item_id: id(v.item_id, 'item'), name, spec: textOrNull(v.spec, 200, 'the spec'), link, readiness: v.readiness }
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
    meter_value: numberOrNull(v.meter_value, 'Enter a valid meter reading.'),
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

async function nextSort(db: Db, table: 'maintenance_groups' | 'maintenance_items' | 'maintenance_parts', column: string, value: string) {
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
    st('delete from maintenance_parts where household_id = ? and item_id in (select id from maintenance_items where group_id = ?)', householdId, groupId),
    st('delete from maintenance_items where household_id = ? and group_id = ?', householdId, groupId),
    st('delete from maintenance_groups where household_id = ? and id = ?', householdId, groupId),
  ])
}

export async function saveItem(db: Db, householdId: string, input: ItemInput, now = new Date()) {
  const [group] = await db.all('select 1 from maintenance_groups where household_id = ? and id = ?', householdId, input.group_id)
  if (!group) throw new UserError('That routine no longer exists.')
  const [existing] = await db.all<MaintenanceItem>('select * from maintenance_items where id = ?', input.id)
  if (existing && existing.household_id !== householdId) throw new UserError('That item belongs to another household.')
  // Fields an older app version leaves out keep their saved values.
  const assetId = input.asset_id !== undefined ? input.asset_id : existing?.asset_id ?? null
  let usage = input.usage_interval !== undefined ? input.usage_interval : existing?.usage_interval ?? null
  let lastMeter = input.last_done_meter !== undefined ? input.last_done_meter : existing?.last_done_meter ?? null
  const seasonMonths = input.season_months !== undefined ? input.season_months : existing?.season_months ?? null
  const seasonDay = seasonMonths ? (input.season_day !== undefined ? input.season_day : existing?.season_day ?? 1) ?? 1 : null
  if (assetId) {
    const [asset] = await db.all<Asset>('select * from assets where household_id = ? and id = ?', householdId, assetId)
    if (!asset) throw new UserError('That asset no longer exists.')
    if (!asset.meter_unit) { usage = null; lastMeter = null }
  } else { usage = null; lastMeter = null }
  const at = now.toISOString()
  const sort = existing ? 0 : await nextSort(db, 'maintenance_items', 'group_id', input.group_id)
  await db.batch([st(
    `insert into maintenance_items (id, household_id, group_id, title, notes, interval_count, interval_unit, cadence,
        next_due, last_done, asset_id, usage_interval, last_done_meter, season_months, season_day, sort_order, created_at, updated_at)
     values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     on conflict (id) do update set group_id = excluded.group_id, title = excluded.title, notes = excluded.notes,
       interval_count = excluded.interval_count, interval_unit = excluded.interval_unit, cadence = excluded.cadence,
       next_due = excluded.next_due, last_done = excluded.last_done, asset_id = excluded.asset_id,
       usage_interval = excluded.usage_interval, last_done_meter = excluded.last_done_meter,
       season_months = excluded.season_months, season_day = excluded.season_day, updated_at = excluded.updated_at
     where maintenance_items.household_id = excluded.household_id`,
    input.id, householdId, input.group_id, input.title, input.notes, input.interval_count, input.interval_unit,
    input.cadence, input.next_due, input.last_done, assetId, usage, lastMeter, seasonMonths, seasonDay, sort, at, at)])
}

export async function deleteItem(db: Db, householdId: string, itemId: string) {
  await db.batch([
    st('delete from maintenance_log where household_id = ? and item_id = ?', householdId, itemId),
    st('delete from maintenance_parts where household_id = ? and item_id = ?', householdId, itemId),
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
  const at = now.toISOString()
  // A meter reading given with the service is also saved on the asset; otherwise the asset's current meter is used.
  let meter: number | null = null
  let readingId: string | null = null
  const statements: Statement[] = []
  if (item.asset_id) {
    const [asset] = await db.all<Asset>('select * from assets where id = ?', item.asset_id)
    if (asset?.meter_unit) {
      if (input.meter_value !== null && input.meter_value !== undefined) {
        meter = input.meter_value
        readingId = crypto.randomUUID()
        statements.push(st(
          `insert into meter_readings (id, household_id, asset_id, read_on, kind, value, notes, recorded_by, created_at)
           values (?, ?, ?, ?, 'reading', ?, ?, ?, ?)`,
          readingId, householdId, asset.id, input.done_on, meter, `Logged with ${item.title}`, email, at))
      } else {
        meter = currentMeter(await db.all<MeterReading>('select * from meter_readings where asset_id = ?', asset.id), asset.id)
      }
    }
  }
  statements.unshift(st(
    `insert into maintenance_log (id, household_id, item_id, done_on, notes, done_by_member_id, recorded_by,
       previous_next_due, previous_last_done, previous_last_done_meter, meter_value, meter_reading_id, created_at)
     values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    input.id, householdId, item.id, input.done_on, input.notes, input.done_by_member_id, email,
    item.next_due, item.last_done, item.last_done_meter, meter, readingId, at))
  if (moves) {
    statements.push(st('update maintenance_items set last_done = ?, next_due = ?, last_done_meter = ?, updated_at = ? where household_id = ? and id = ?',
      input.done_on, nextDueAfter(item, input.done_on), meter ?? item.last_done_meter, at, householdId, item.id))
    // Supplies are used up: their readiness goes back to Not sure for next time.
    statements.push(st(`update maintenance_parts set readiness = 'not_sure', updated_at = ? where household_id = ? and item_id = ?`,
      at, householdId, item.id))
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
  if (entry.meter_reading_id) statements.push(st('delete from meter_readings where id = ?', entry.meter_reading_id))
  if (later) {
    statements.push(st('update maintenance_log set previous_next_due = ?, previous_last_done = ?, previous_last_done_meter = ? where id = ?',
      entry.previous_next_due, entry.previous_last_done, entry.previous_last_done_meter, later.id))
  } else {
    statements.push(st('update maintenance_items set next_due = ?, last_done = ?, last_done_meter = ?, updated_at = ? where household_id = ? and id = ?',
      entry.previous_next_due, entry.previous_last_done, entry.previous_last_done_meter, now.toISOString(), householdId, entry.item_id))
  }
  await db.batch(statements)
}

/** Staggers a routine's items across one interval starting on `start`, so they come due on different days. */
export async function spreadGroup(db: Db, householdId: string, groupId: string, start: unknown, now = new Date()) {
  if (!validDate(start)) throw new UserError('Pick a start date.')
  const items = await db.all<MaintenanceItem>(
    'select * from maintenance_items where household_id = ? and group_id = ? order by sort_order, created_at, id', householdId, groupId)
  const dates = spreadDueDates(items, start)
  await db.batch(items.filter((item) => dates.has(item.id)).map((item) => st('update maintenance_items set next_due = ?, updated_at = ? where id = ?',
    dates.get(item.id)!, now.toISOString(), item.id)))
}

export async function saveAsset(db: Db, householdId: string, input: AssetInput, now = new Date()) {
  const [existing] = await db.all<Asset>('select * from assets where id = ?', input.id)
  if (existing && existing.household_id !== householdId) throw new UserError('That asset belongs to another household.')
  const at = now.toISOString()
  const sort = existing ? 0 : (((await db.all<{ n: number | null }>('select max(sort_order) as n from assets where household_id = ?', householdId))[0]?.n ?? -1) + 1)
  const statements = [st(
    `insert into assets (id, household_id, name, category, location, make_model, serial, notes, meter_unit, sort_order, created_at, updated_at)
     values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     on conflict (id) do update set name = excluded.name, category = excluded.category, location = excluded.location,
       make_model = excluded.make_model, serial = excluded.serial, notes = excluded.notes, meter_unit = excluded.meter_unit,
       updated_at = excluded.updated_at
     where assets.household_id = excluded.household_id`,
    input.id, householdId, input.name, input.category, input.location, input.make_model, input.serial, input.notes,
    input.meter_unit, sort, at, at)]
  if (existing?.meter_unit && !input.meter_unit) {
    // No meter any more: usage intervals on its items can't apply.
    statements.push(st('update maintenance_items set usage_interval = null, last_done_meter = null, updated_at = ? where asset_id = ?', at, input.id))
  }
  await db.batch(statements)
}

/** Deletes an asset and its readings. Its maintenance items stay, no longer tied to it. */
export async function deleteAsset(db: Db, householdId: string, assetId: string, now = new Date()) {
  await db.batch([
    st(`update maintenance_items set asset_id = null, usage_interval = null, last_done_meter = null, updated_at = ?
        where household_id = ? and asset_id = ?`, now.toISOString(), householdId, assetId),
    st('update maintenance_log set meter_reading_id = null where meter_reading_id in (select id from meter_readings where asset_id = ?)', assetId),
    st('delete from meter_readings where household_id = ? and asset_id = ?', householdId, assetId),
    st('delete from assets where household_id = ? and id = ?', householdId, assetId),
  ])
}

export async function addReading(db: Db, householdId: string, input: ReadingInput, email: string | null, now = new Date()) {
  const [asset] = await db.all<Asset>('select * from assets where household_id = ? and id = ?', householdId, input.asset_id)
  if (!asset) throw new UserError('That asset no longer exists.')
  if (!asset.meter_unit) throw new UserError('Set what this asset’s meter counts first.')
  if (input.read_on > addDays(await householdToday(db, householdId, now), 1)) throw new UserError('The date can’t be in the future.')
  const [duplicate] = await db.all('select 1 from meter_readings where id = ?', input.id)
  if (duplicate) return
  await db.batch([st(
    `insert into meter_readings (id, household_id, asset_id, read_on, kind, value, notes, recorded_by, created_at)
     values (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    input.id, householdId, asset.id, input.read_on, input.kind, input.value, input.notes, email, now.toISOString())])
}

export async function deleteReading(db: Db, householdId: string, readingId: string) {
  await db.batch([
    st('update maintenance_log set meter_reading_id = null where household_id = ? and meter_reading_id = ?', householdId, readingId),
    st('delete from meter_readings where household_id = ? and id = ?', householdId, readingId),
  ])
}

export async function savePart(db: Db, householdId: string, input: PartInput, now = new Date()) {
  const [item] = await db.all('select 1 from maintenance_items where household_id = ? and id = ?', householdId, input.item_id)
  if (!item) throw new UserError('That item no longer exists.')
  const [existing] = await db.all<{ household_id: string }>('select household_id from maintenance_parts where id = ?', input.id)
  if (existing && existing.household_id !== householdId) throw new UserError('That part belongs to another household.')
  const at = now.toISOString()
  const sort = existing ? 0 : await nextSort(db, 'maintenance_parts', 'item_id', input.item_id)
  await db.batch([st(
    `insert into maintenance_parts (id, household_id, item_id, name, spec, link, readiness, sort_order, created_at, updated_at)
     values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     on conflict (id) do update set name = excluded.name, spec = excluded.spec, link = excluded.link,
       readiness = excluded.readiness, updated_at = excluded.updated_at
     where maintenance_parts.household_id = excluded.household_id`,
    input.id, householdId, input.item_id, input.name, input.spec, input.link, input.readiness, sort, at, at)])
}

export async function deletePart(db: Db, householdId: string, partId: string) {
  await db.batch([st('delete from maintenance_parts where household_id = ? and id = ?', householdId, partId)])
}
