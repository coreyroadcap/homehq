// Recurring maintenance: routines (groups like "Bathrooms" or "HVAC") holding items that repeat on an interval.
// Shared by the browser app and the Worker. Dates are household-local 'YYYY-MM-DD'.
import { addDays, isDate, sundayOf } from './tasks'

export const intervalUnits = [
  { value: 'day', label: 'days', one: 'day' },
  { value: 'week', label: 'weeks', one: 'week' },
  { value: 'month', label: 'months', one: 'month' },
] as const
export type IntervalUnit = (typeof intervalUnits)[number]['value']

/**
 * from_done: the next due date counts from the day it was actually done (the default).
 * fixed: the schedule keeps its own rhythm; doing it late or early doesn't shift later due dates.
 */
export type Cadence = 'from_done' | 'fixed'

export interface MaintenanceGroup {
  id: string
  household_id: string
  title: string
  notes: string | null
  sort_order: number
  created_at: string
  updated_at: string
}

export interface MaintenanceItem {
  id: string
  household_id: string
  group_id: string
  title: string
  notes: string | null
  interval_count: number
  interval_unit: IntervalUnit
  cadence: Cadence
  /** Null until a baseline is set: nothing is due for an item whose history is unknown. */
  next_due: string | null
  last_done: string | null
  /** The asset this item looks after, if any. */
  asset_id: string | null
  /** Also due every this many meter units (miles, hours) when the asset has a meter: whichever comes first. */
  usage_interval: number | null
  /** The meter at the last service. Null means the usage baseline is unknown, so usage never makes it due. */
  last_done_meter: number | null
  /** Seasonal schedule: months it comes due each year, as '4,10'. Null means the interval schedule applies. */
  season_months: string | null
  /** Day of the month a seasonal item comes due (clamped to short months). */
  season_day: number | null
  sort_order: number
  created_at: string
  updated_at: string
}

export const assetCategories = [
  { value: 'house_system', label: 'House systems' },
  { value: 'appliance', label: 'Appliances' },
  { value: 'vehicle', label: 'Vehicles' },
  { value: 'equipment', label: 'Equipment' },
  { value: 'other', label: 'Other' },
] as const
export type AssetCategory = (typeof assetCategories)[number]['value']

export const meterUnits = [
  { value: 'miles', label: 'miles', short: 'mi' },
  { value: 'km', label: 'kilometers', short: 'km' },
  { value: 'hours', label: 'hours', short: 'h' },
] as const
export type MeterUnit = (typeof meterUnits)[number]['value']

export interface Asset {
  id: string
  household_id: string
  name: string
  category: AssetCategory
  location: string | null
  make_model: string | null
  serial: string | null
  notes: string | null
  meter_unit: MeterUnit | null
  sort_order: number
  created_at: string
  updated_at: string
}

export interface AssetInput {
  id: string
  name: string
  category: AssetCategory
  location: string | null
  make_model: string | null
  serial: string | null
  notes: string | null
  meter_unit: MeterUnit | null
}

/** 'reading': what the meter showed. 'usage': how much was used, for equipment without a meter. */
export type ReadingKind = 'reading' | 'usage'

export interface MeterReading {
  id: string
  household_id: string
  asset_id: string
  read_on: string
  kind: ReadingKind
  value: number
  notes: string | null
  recorded_by: string | null
  created_at: string
}

export interface ReadingInput { id: string; asset_id: string; read_on: string; kind: ReadingKind; value: number; notes: string | null }

export const readinessOptions = [
  { value: 'not_sure', label: 'Not sure' },
  { value: 'on_hand', label: 'On hand' },
  { value: 'need_to_buy', label: 'Need to buy' },
] as const
export type Readiness = (typeof readinessOptions)[number]['value']

export interface MaintenancePart {
  id: string
  household_id: string
  item_id: string
  name: string
  spec: string | null
  link: string | null
  readiness: Readiness
  sort_order: number
  created_at: string
  updated_at: string
}

export interface PartInput { id: string; item_id: string; name: string; spec: string | null; link: string | null; readiness: Readiness }

export interface MaintenanceLogEntry {
  id: string
  household_id: string
  item_id: string
  done_on: string
  notes: string | null
  /** Optional family member who did it. */
  done_by_member_id: string | null
  /** Signed-in adult who recorded it. */
  recorded_by: string | null
  /** Meter at the time of service, when the item's asset has a meter. */
  meter_value: number | null
  created_at: string
}

export interface MaintenanceData {
  groups: MaintenanceGroup[]
  items: MaintenanceItem[]
  log: MaintenanceLogEntry[]
  assets: Asset[]
  readings: MeterReading[]
  parts: MaintenancePart[]
}

export interface GroupInput { id: string; title: string; notes: string | null }

export interface ItemInput {
  id: string
  group_id: string
  title: string
  notes: string | null
  interval_count: number
  interval_unit: IntervalUnit
  cadence: Cadence
  next_due: string | null
  last_done: string | null
  asset_id?: string | null
  usage_interval?: number | null
  last_done_meter?: number | null
  season_months?: string | null
  season_day?: number | null
}

export interface CompletionInput {
  id: string
  item_id: string
  done_on: string
  notes: string | null
  done_by_member_id: string | null
  /** Meter reading at the time; also saved as a reading on the asset. */
  meter_value?: number | null
}

export const isAssetCategory = (v: unknown): v is AssetCategory => assetCategories.some((c) => c.value === v)
export const isMeterUnit = (v: unknown): v is MeterUnit => meterUnits.some((u) => u.value === v)
export const isReadiness = (v: unknown): v is Readiness => readinessOptions.some((r) => r.value === v)

/**
 * An asset's current meter: the latest reading, plus any usage logged on or after that reading's day.
 * Null when nothing has been recorded.
 */
export function currentMeter(readings: MeterReading[], assetId: string): number | null {
  const list = readings.filter((r) => r.asset_id === assetId)
    .sort((a, b) => a.read_on.localeCompare(b.read_on) || a.created_at.localeCompare(b.created_at))
  if (!list.length) return null
  let total = 0
  for (const r of list) total = r.kind === 'reading' ? r.value : total + r.value
  return total
}

export function meterLabel(value: number, unit: MeterUnit) {
  const short = meterUnits.find((u) => u.value === unit)!.short
  return `${value.toLocaleString('en-US', { maximumFractionDigits: 1 })} ${short}`
}

/** Meter value at which usage makes the item due, or null if it has no usage interval or baseline. */
export function nextDueMeter(item: Pick<MaintenanceItem, 'usage_interval' | 'last_done_meter'>) {
  return item.usage_interval && item.last_done_meter !== null ? item.last_done_meter + item.usage_interval : null
}

/** Due state from usage alone. Heads-up within a tenth of the interval. */
export function usageState(item: Pick<MaintenanceItem, 'usage_interval' | 'last_done_meter'>, meter: number | null): DueState {
  const due = nextDueMeter(item)
  if (due === null || meter === null) return 'unscheduled'
  if (meter >= due) return 'overdue'
  if (meter >= due - item.usage_interval! / 10) return 'soon'
  return 'later'
}

const urgency: Record<DueState, number> = { overdue: 0, today: 1, soon: 2, later: 3, unscheduled: 4 }

/** The more urgent of the date and usage states: whichever comes first. */
export function combinedState(item: MaintenanceItem, today: string, meter: number | null): DueState {
  const byDate = dueState(item, today)
  const byUsage = usageState(item, meter)
  return urgency[byUsage] < urgency[byDate] ? byUsage : byDate
}

/** Current meter per asset id. */
export function meterMap(data: Pick<MaintenanceData, 'assets' | 'readings'>) {
  return new Map(data.assets.map((a) => [a.id, a.meter_unit ? currentMeter(data.readings, a.id) : null]))
}

export const isIntervalUnit = (v: unknown): v is IntervalUnit => intervalUnits.some((u) => u.value === v)
export const isCadence = (v: unknown): v is Cadence => v === 'from_done' || v === 'fixed'

const daysInMonth = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate()

/** Adds whole months, keeping the day of month where it exists (Nov 30 + 3 months = Feb 28). */
export function addMonths(date: string, months: number) {
  const [y, m, d] = date.split('-').map(Number)
  const index = y * 12 + (m - 1) + months
  const year = Math.floor(index / 12)
  const month = index - year * 12 + 1
  const day = Math.min(d, daysInMonth(year, month))
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

export function addInterval(date: string, count: number, unit: IntervalUnit, times = 1) {
  if (unit === 'month') return addMonths(date, count * times)
  return addDays(date, count * times * (unit === 'week' ? 7 : 1))
}

/** Rough length of one interval in days, for spreading items out and heads-up windows. */
export function intervalDays(count: number, unit: IntervalUnit) {
  return count * (unit === 'month' ? 30 : unit === 'week' ? 7 : 1)
}

export const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** Season shortcuts for the month picker: the month each season's job usually lands in. */
export const seasonMonths = [
  { label: 'Spring', month: 4 },
  { label: 'Summer', month: 6 },
  { label: 'Fall', month: 10 },
  { label: 'Winter', month: 12 },
] as const

/** Reads '4,10' into sorted unique months 1–12. Returns [] for anything invalid. */
export function parseMonths(value: string | null | undefined): number[] {
  if (!value) return []
  const months = value.split(',').map(Number)
  if (months.some((m) => !Number.isInteger(m) || m < 1 || m > 12)) return []
  return [...new Set(months)].sort((a, b) => a - b)
}

export const formatMonths = (months: number[]) => [...new Set(months)].sort((a, b) => a - b).join(',')

/** The first seasonal due date strictly after `after`: the chosen day in one of the chosen months, clamped to the month's length. */
export function seasonalNext(months: number[], day: number, after: string) {
  if (!months.length) throw new Error('No months chosen')
  let year = Number(after.slice(0, 4))
  for (;;) {
    for (const month of months) {
      const date = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(Math.min(day, daysInMonth(year, month))).padStart(2, '0')}`
      if (date > after) return date
    }
    year += 1
  }
}

type Schedule = Pick<MaintenanceItem, 'interval_count' | 'interval_unit' | 'cadence' | 'next_due'>
  & Partial<Pick<MaintenanceItem, 'season_months' | 'season_day'>>

/** The due date after recording that the item was done on `doneOn`. */
export function nextDueAfter(item: Schedule, doneOn: string) {
  const months = parseMonths(item.season_months)
  if (months.length) {
    // Skip the occurrence just done, even when it was done early: count from whichever is later, the day done or the due date.
    const from = item.next_due && item.next_due > doneOn ? item.next_due : doneOn
    return seasonalNext(months, item.season_day ?? 1, from)
  }
  const { interval_count: count, interval_unit: unit } = item
  if (item.cadence === 'fixed' && item.next_due) {
    // Keep the schedule's rhythm: step forward from the old due date until it lands after the day it was done.
    const anchor = item.next_due
    let times = 1
    let next = addInterval(anchor, count, unit, times)
    while (next <= doneOn) next = addInterval(anchor, count, unit, ++times)
    return next
  }
  return addInterval(doneOn, count, unit)
}

/** "Every 3 months", or for seasonal items "Each Apr 1 and Oct 1". */
export function scheduleLabel(item: Pick<MaintenanceItem, 'interval_count' | 'interval_unit'> & Partial<Pick<MaintenanceItem, 'season_months' | 'season_day'>>) {
  const months = parseMonths(item.season_months)
  if (!months.length) return intervalLabel(item.interval_count, item.interval_unit)
  const day = item.season_day ?? 1
  const parts = months.map((m) => `${monthNames[m - 1]} ${day}`)
  return `Each ${parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0]}`
}

export function intervalLabel(count: number, unit: IntervalUnit) {
  const names = intervalUnits.find((u) => u.value === unit)!
  if (count === 1) return `Every ${names.one}`
  return `Every ${count} ${names.label}`
}

export type DueState = 'overdue' | 'today' | 'soon' | 'later' | 'unscheduled'

/** Heads-up window: a few days ahead for short intervals, a week for long ones. */
export function headsUpDays(count: number, unit: IntervalUnit) {
  return Math.max(1, Math.min(7, Math.floor(intervalDays(count, unit) / 4)))
}

export function dueState(item: Pick<MaintenanceItem, 'next_due' | 'interval_count' | 'interval_unit'> & Partial<Pick<MaintenanceItem, 'season_months'>>, today: string): DueState {
  if (!item.next_due) return 'unscheduled'
  if (item.next_due < today) return 'overdue'
  if (item.next_due === today) return 'today'
  // Seasonal jobs get two weeks' notice, enough to plan a weekend and buy supplies.
  const notice = parseMonths(item.season_months).length ? 14 : headsUpDays(item.interval_count, item.interval_unit)
  if (item.next_due <= addDays(today, notice)) return 'soon'
  return 'later'
}

/** Items due on or before the Saturday that ends the week of `today`, overdue first. Unscheduled items never count. */
export function dueThisWeek(items: MaintenanceItem[], today: string, meters: Map<string, number | null> = new Map()) {
  return dueInWeek(items, sundayOf(today), today, meters)
}

/** Sort key: usage-due items count as due today. */
const dueKey = (item: MaintenanceItem, today: string, meters: Map<string, number | null>) => {
  const usage = usageState(item, item.asset_id ? meters.get(item.asset_id) ?? null : null)
  const date = item.next_due ?? '9999-12-31'
  return usage === 'overdue' || usage === 'soon' ? (date < today ? date : today) : date
}

/** Items due inside a given Sunday–Saturday week (overdue ones included when it is the current week). */
export function dueInWeek(items: MaintenanceItem[], weekStart: string, today: string, meters: Map<string, number | null> = new Map()) {
  const saturday = addDays(weekStart, 6)
  const current = sundayOf(today) === weekStart
  const byDate = (i: MaintenanceItem) => !!i.next_due && i.next_due <= saturday && (i.next_due >= weekStart || current)
  // Usage can't be predicted by day, so usage-due items show in the current week only.
  const byUsage = (i: MaintenanceItem) => current && ['overdue', 'soon']
    .includes(usageState(i, i.asset_id ? meters.get(i.asset_id) ?? null : null))
  return items.filter((i) => byDate(i) || byUsage(i))
    .sort((a, b) => dueKey(a, today, meters).localeCompare(dueKey(b, today, meters)) || a.sort_order - b.sort_order)
}

/**
 * Spreads a routine's items across one interval so they don't all land on the same day,
 * starting from `start`. Returns the new due date for each item id, in the given order.
 */
export function spreadDueDates(all: (Pick<MaintenanceItem, 'id' | 'interval_count' | 'interval_unit'> & Partial<Pick<MaintenanceItem, 'season_months'>>)[], start: string) {
  // Seasonal items keep their months; only interval items are spread.
  const items = all.filter((i) => !parseMonths(i.season_months).length)
  if (!items.length) return new Map<string, string>()
  const span = Math.min(...items.map((i) => intervalDays(i.interval_count, i.interval_unit)))
  return new Map(items.map((item, index) => [item.id, addDays(start, Math.floor((index * span) / items.length))]))
}

export const validDate = (v: unknown): v is string => isDate(v)
