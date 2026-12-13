import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { dateLabel } from '@/features/calendar/calendar'
import { combinedState, currentMeter, dueState, intervalLabel, meterLabel, type MaintenanceData, type MaintenanceItem } from '@shared/maintenance'
import { doneTodayEntry, maintenanceDueLabel, usageDueLabel, type MaintenanceAction } from './maintenance'

/**
 * One recurring item with a check box. Checking records it as done today and moves the next due date;
 * unchecking the same day undoes that entry exactly.
 */
export function ItemRow({ data, item, today, run, groupTitle, expanded, onOpen, children }: {
  data: MaintenanceData
  item: MaintenanceItem
  today: string
  run: (action: MaintenanceAction) => void
  /** Shown when the row appears outside its routine (Home, Tasks). */
  groupTitle?: string
  expanded?: boolean
  onOpen?: () => void
  children?: ReactNode
}) {
  const entry = doneTodayEntry(data, item, today)
  const done = !!entry
  const asset = item.asset_id ? data.assets.find((a) => a.id === item.asset_id) : undefined
  const meter = asset?.meter_unit ? currentMeter(data.readings, asset.id) : null
  const state = combinedState(item, today, meter)
  const usage = usageDueLabel(item, asset, meter)
  const partsToBuy = data.parts.filter((p) => p.item_id === item.id && p.readiness === 'need_to_buy').length
  function toggle(checked: boolean) {
    if (checked) {
      run({ kind: 'complete', entry: { id: crypto.randomUUID(), item_id: item.id, done_on: today, notes: null, done_by_member_id: null } })
    } else if (entry) {
      run({ kind: 'delete_entry', id: entry.id })
    }
  }
  const due = done && item.next_due
    ? `Done today · next ${dateLabel(item.next_due, { weekday: 'short', month: 'short', day: 'numeric' })}`
    : usage && !item.next_due ? usage.replace(/^or at/, 'Due at')
      : usage?.startsWith('Due') && !['overdue', 'today'].includes(dueState(item, today))
        ? `${usage} or ${maintenanceDueLabel(item, today).replace(/^Due /, 'by ')}`
        : [maintenanceDueLabel(item, today), usage?.startsWith('Due') ? `· ${usage.replace(/^Due:? /, '')}` : usage].filter(Boolean).join(' ')
  const meta = [groupTitle, asset && !groupTitle?.includes(asset.name) ? asset.name : null,
    intervalLabel(item.interval_count, item.interval_unit) + (item.usage_interval && asset?.meter_unit ? ` or ${meterLabel(item.usage_interval, asset.meter_unit)}` : ''), partsToBuy ? `${partsToBuy} to buy` : null].filter(Boolean).join(' · ')
  const body = (
    <>
      <span className={cn('block font-medium', done && 'text-muted-foreground line-through')}>{item.title}</span>
      <span className="block text-xs">
        <span className={cn(done ? 'text-emerald-700 dark:text-emerald-300'
          : state === 'overdue' ? 'font-semibold text-red-700 dark:text-red-300'
            : state === 'today' ? 'font-semibold text-amber-800 dark:text-amber-200'
              : 'text-muted-foreground')}>{due}</span>
        <span className="text-muted-foreground"> · {meta}</span>
      </span>
    </>
  )
  return (
    <article className={cn('rounded-xl border border-border bg-card text-card-foreground', expanded && 'ring-2 ring-primary/40')}>
      <div className="flex items-center gap-1 pr-2 pl-1">
        <label className="flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center">
          <input type="checkbox" className="size-6 accent-primary" checked={done} onChange={(e) => toggle(e.target.checked)}
            aria-label={`${item.title} done today`} />
        </label>
        {onOpen ? (
          <button type="button" aria-expanded={expanded} onClick={onOpen} className="min-h-11 flex-1 py-2 text-left">{body}</button>
        ) : <div className="min-h-11 flex-1 py-2">{body}</div>}
      </div>
      {children}
    </article>
  )
}
