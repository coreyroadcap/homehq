import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiGet, apiRpc } from '@/lib/api'
import { dateLabel } from '@/features/calendar/calendar'
import {
  meterLabel, nextDueAfter, nextDueMeter, parseMonths, seasonalNext, type IntervalUnit, type Asset, type AssetInput, type CompletionInput, type GroupInput, type ItemInput,
  type MaintenanceData, type MaintenanceItem, type PartInput, type ReadingInput,
} from '@shared/maintenance'
import { addDays } from '@shared/tasks'

export const maintenanceKey = (householdId: string) => ['maintenance', householdId] as const

export function useMaintenance(householdId: string) {
  return useQuery({
    queryKey: maintenanceKey(householdId),
    queryFn: () => apiGet<MaintenanceData>(`households/${encodeURIComponent(householdId)}/maintenance`),
  })
}

export type MaintenanceAction =
  | { kind: 'save_group'; group: GroupInput }
  | { kind: 'delete_group'; id: string }
  | { kind: 'save_item'; item: ItemInput }
  | { kind: 'delete_item'; id: string }
  | { kind: 'complete'; entry: CompletionInput }
  | { kind: 'delete_entry'; id: string }
  | { kind: 'spread'; groupId: string; start: string }
  | { kind: 'save_asset'; asset: AssetInput }
  | { kind: 'delete_asset'; id: string }
  | { kind: 'add_reading'; reading: ReadingInput }
  | { kind: 'delete_reading'; id: string }
  | { kind: 'save_part'; part: PartInput }
  | { kind: 'delete_part'; id: string }

function send(householdId: string, action: MaintenanceAction) {
  const p_household_id = householdId
  switch (action.kind) {
    case 'save_group': return apiRpc('save_maintenance_group', { p_household_id, p_group: action.group })
    case 'delete_group': return apiRpc('delete_maintenance_group', { p_household_id, p_group_id: action.id })
    case 'save_item': return apiRpc('save_maintenance_item', { p_household_id, p_item: action.item })
    case 'delete_item': return apiRpc('delete_maintenance_item', { p_household_id, p_item_id: action.id })
    case 'complete': return apiRpc('complete_maintenance_item', { p_household_id, p_entry: action.entry })
    case 'delete_entry': return apiRpc('delete_maintenance_entry', { p_household_id, p_entry_id: action.id })
    case 'spread': return apiRpc('spread_maintenance_group', { p_household_id, p_group_id: action.groupId, p_start: action.start })
    case 'save_asset': return apiRpc('save_asset', { p_household_id, p_asset: action.asset })
    case 'delete_asset': return apiRpc('delete_asset', { p_household_id, p_asset_id: action.id })
    case 'add_reading': return apiRpc('add_meter_reading', { p_household_id, p_reading: action.reading })
    case 'delete_reading': return apiRpc('delete_meter_reading', { p_household_id, p_reading_id: action.id })
    case 'save_part': return apiRpc('save_maintenance_part', { p_household_id, p_part: action.part })
    case 'delete_part': return apiRpc('delete_maintenance_part', { p_household_id, p_part_id: action.id })
  }
}

/** Shows the obvious part of a change right away; the reload afterwards brings exact dates and history. */
function applyLocally(data: MaintenanceData, action: MaintenanceAction): MaintenanceData {
  const now = new Date().toISOString()
  switch (action.kind) {
    case 'complete': {
      const { entry } = action
      return {
        ...data,
        items: data.items.map((i) => (i.id === entry.item_id && (!i.last_done || entry.done_on >= i.last_done)
          ? { ...i, last_done: entry.done_on, next_due: nextDueAfter(i, entry.done_on) } : i)),
        log: [{ ...entry, meter_value: entry.meter_value ?? null, household_id: '', recorded_by: null, created_at: now }, ...data.log],
      }
    }
    case 'delete_entry': return { ...data, log: data.log.filter((e) => e.id !== action.id) }
    case 'save_part': {
      const exists = data.parts.some((p) => p.id === action.part.id)
      return {
        ...data,
        parts: exists ? data.parts.map((p) => (p.id === action.part.id ? { ...p, ...action.part } : p))
          : [...data.parts, { ...action.part, household_id: '', sort_order: Number.MAX_SAFE_INTEGER, created_at: now, updated_at: now }],
      }
    }
    case 'delete_part': return { ...data, parts: data.parts.filter((p) => p.id !== action.id) }
    case 'add_reading': return {
      ...data, readings: [{ ...action.reading, household_id: '', recorded_by: null, created_at: now }, ...data.readings],
    }
    case 'delete_reading': return { ...data, readings: data.readings.filter((r) => r.id !== action.id) }
    case 'delete_item': return { ...data, items: data.items.filter((i) => i.id !== action.id) }
    case 'delete_group': return {
      ...data, groups: data.groups.filter((g) => g.id !== action.id), items: data.items.filter((i) => i.group_id !== action.id),
    }
    default: return data
  }
}

export function useMaintenanceAction(householdId: string) {
  const client = useQueryClient()
  const key = maintenanceKey(householdId)
  return useMutation({
    mutationFn: (action: MaintenanceAction) => send(householdId, action),
    onMutate: async (action) => {
      await client.cancelQueries({ queryKey: key })
      const previous = client.getQueryData<MaintenanceData>(key)
      if (previous) client.setQueryData<MaintenanceData>(key, applyLocally(previous, action))
      return { previous }
    },
    onError: (_error, _action, context) => {
      if (context?.previous) client.setQueryData(key, context.previous)
    },
    onSettled: () => client.invalidateQueries({ queryKey: key }),
  })
}

/** The newest history entry for an item that was logged as done today, so unchecking can undo it. */
export function doneTodayEntry(data: MaintenanceData, item: MaintenanceItem, today: string) {
  if (item.last_done !== today) return null
  return data.log.filter((e) => e.item_id === item.id && e.done_on === today)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null
}

const short = (day: string, today: string) => dateLabel(day, day.slice(0, 4) === today.slice(0, 4)
  ? { weekday: 'short', month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' })

export function maintenanceDueLabel(item: MaintenanceItem, today: string) {
  const due = item.next_due
  if (!due) return 'Not scheduled yet'
  if (due < today) {
    const days = Math.round((Date.parse(today) - Date.parse(due)) / 86_400_000)
    return `Overdue ${days} ${days === 1 ? 'day' : 'days'}`
  }
  if (due === today) return 'Due today'
  if (due === addDays(today, 1)) return 'Due tomorrow'
  return `Due ${short(due, today)}`
}

/** "Due at 15,000 mi" for an item with a usage interval and baseline, else null. */
export function usageDueLabel(item: MaintenanceItem, asset: Asset | undefined, meter: number | null) {
  const due = nextDueMeter(item)
  if (due === null || !asset?.meter_unit) return null
  if (meter !== null && meter >= due) return `Due: past ${meterLabel(due, asset.meter_unit)}`
  if (meter !== null && due - meter <= item.usage_interval! / 10) {
    return `Due in ${meterLabel(due - meter, asset.meter_unit)} (at ${meterLabel(due, asset.meter_unit)})`
  }
  return `or at ${meterLabel(due, asset.meter_unit)}`
}

export const lastDoneLabel = (item: MaintenanceItem, today: string) =>
  item.last_done ? (item.last_done === today ? 'Done today' : `Last done ${short(item.last_done, today)}`) : 'Never logged'

export interface ScheduleDraft {
  mode: 'interval' | 'season'
  count: string
  unit: IntervalUnit
  months: number[]
  day: string
}

/** First seasonal date on or after today, to prefill "next due" when a seasonal schedule is picked. */
export function firstSeasonalDue(draft: ScheduleDraft, today: string) {
  return draft.months.length ? seasonalNext(draft.months, Number(draft.day) || 1, addDays(today, -1)) : null
}

/** Fields to send for a schedule draft. */
export function scheduleInput(draft: ScheduleDraft) {
  return draft.mode === 'season'
    ? { interval_count: 1, interval_unit: 'month' as const, season_months: draft.months.join(','), season_day: Number(draft.day) || 1 }
    : { interval_count: Number(draft.count) || 1, interval_unit: draft.unit, season_months: null, season_day: null }
}

/** Form state for an item's saved schedule. */
export function draftOf(item: Pick<MaintenanceItem, 'interval_count' | 'interval_unit' | 'season_months' | 'season_day'>): ScheduleDraft {
  const months = parseMonths(item.season_months)
  return {
    mode: months.length ? 'season' : 'interval', count: String(item.interval_count), unit: item.interval_unit,
    months, day: String(item.season_day ?? 1),
  }
}
