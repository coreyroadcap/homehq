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
  sort_order: number
  created_at: string
  updated_at: string
}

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
  created_at: string
}

export interface MaintenanceData {
  groups: MaintenanceGroup[]
  items: MaintenanceItem[]
  log: MaintenanceLogEntry[]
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
}

export interface CompletionInput {
  id: string
  item_id: string
  done_on: string
  notes: string | null
  done_by_member_id: string | null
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

/** The due date after recording that the item was done on `doneOn`. */
export function nextDueAfter(item: Pick<MaintenanceItem, 'interval_count' | 'interval_unit' | 'cadence' | 'next_due'>, doneOn: string) {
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

export function dueState(item: Pick<MaintenanceItem, 'next_due' | 'interval_count' | 'interval_unit'>, today: string): DueState {
  if (!item.next_due) return 'unscheduled'
  if (item.next_due < today) return 'overdue'
  if (item.next_due === today) return 'today'
  if (item.next_due <= addDays(today, headsUpDays(item.interval_count, item.interval_unit))) return 'soon'
  return 'later'
}

/** Items due on or before the Saturday that ends the week of `today`, overdue first. Unscheduled items never count. */
export function dueThisWeek(items: MaintenanceItem[], today: string) {
  const saturday = addDays(sundayOf(today), 6)
  return items.filter((i) => i.next_due && i.next_due <= saturday)
    .sort((a, b) => a.next_due!.localeCompare(b.next_due!) || a.sort_order - b.sort_order)
}

/** Items due inside a given Sunday–Saturday week (overdue ones included when it is the current week). */
export function dueInWeek(items: MaintenanceItem[], weekStart: string, today: string) {
  const saturday = addDays(weekStart, 6)
  const current = sundayOf(today) === weekStart
  return items.filter((i) => i.next_due && i.next_due <= saturday && (i.next_due >= weekStart || current))
    .sort((a, b) => a.next_due!.localeCompare(b.next_due!) || a.sort_order - b.sort_order)
}

/**
 * Spreads a routine's items across one interval so they don't all land on the same day,
 * starting from `start`. Returns the new due date for each item id, in the given order.
 */
export function spreadDueDates(items: Pick<MaintenanceItem, 'id' | 'interval_count' | 'interval_unit'>[], start: string) {
  if (!items.length) return new Map<string, string>()
  const span = Math.min(...items.map((i) => intervalDays(i.interval_count, i.interval_unit)))
  return new Map(items.map((item, index) => [item.id, addDays(start, Math.floor((index * span) / items.length))]))
}

export const validDate = (v: unknown): v is string => isDate(v)
