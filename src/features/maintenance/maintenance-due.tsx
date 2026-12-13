import { useMemo } from 'react'
import { Link } from 'react-router'
import { dueInWeek, meterMap, type MaintenanceItem } from '@shared/maintenance'
import { sundayOf } from '@shared/tasks'
import { ItemRow } from './item-row'
import { useMaintenance, useMaintenanceAction } from './maintenance'

/**
 * Recurring maintenance due in a week (overdue items too when it is the current week), with check boxes.
 * Items checked off today stay listed until tomorrow so the check can be undone. Renders nothing when nothing is due.
 */
export function MaintenanceDue({ householdId, today, week = sundayOf(today), variant = 'card' }: {
  householdId: string; today: string; week?: string; variant?: 'card' | 'section'
}) {
  const query = useMaintenance(householdId)
  const action = useMaintenanceAction(householdId)
  const list = useMemo(() => {
    const data = query.data
    if (!data) return []
    const due = dueInWeek(data.items, week, today, meterMap(data))
    const doneToday = week === sundayOf(today)
      ? data.items.filter((i) => i.last_done === today && !due.includes(i)) : []
    return [...due, ...doneToday] as MaintenanceItem[]
  }, [query.data, week, today])
  if (!query.data || !list.length) return null
  const groups = new Map(query.data.groups.map((g) => [g.id, g.title]))
  const left = list.filter((i) => i.last_done !== today).length
  const content = (
    <>
      <div className="flex items-center justify-between gap-2">
        <h2 className={variant === 'card' ? 'text-lg font-semibold' : 'font-semibold'}>
          Maintenance {variant === 'section' ? 'this week' : 'due'}
          <span className="ml-2 text-sm font-normal text-muted-foreground">{left ? `${left} to do` : 'All done'}</span>
        </h2>
        <Link className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline-offset-4 hover:underline" to="/maintenance">
          All routines
        </Link>
      </div>
      <ul className="space-y-2">
        {list.map((item) => (
          <li key={item.id}>
            <ItemRow data={query.data} item={item} today={today} run={(a) => action.mutate(a)} groupTitle={groups.get(item.group_id)} />
          </li>
        ))}
      </ul>
      {action.error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">Not saved. {action.error.message}</p>}
    </>
  )
  return variant === 'card'
    ? <section className="panel space-y-2" aria-label="Maintenance due">{content}</section>
    : <section className="space-y-2" aria-label="Maintenance this week">{content}</section>
}
