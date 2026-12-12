import { useMemo } from 'react'
import { Link } from 'react-router'
import { Loading } from '@/components/ui/async-state'
import { cn } from '@/lib/utils'
import { sundayOf } from '@shared/tasks'
import { buildBoard, useTaskAction, useTasks } from './tasks'

/** The dashboard's task card: today's plan in order, plus how much is left for the rest of the week. */
export function TodayTasks({ householdId, today }: { householdId: string; today: string }) {
  const query = useTasks(householdId)
  const action = useTaskAction(householdId)
  const board = useMemo(() => buildBoard(query.data?.tasks ?? [], today), [query.data, today])
  const week = board.week(sundayOf(today))
  const list = week.days.get(today) ?? []
  const anyDayLeft = week.anyDay.filter((t) => t.status === 'open').length
  return (
    <section className="panel space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Today’s tasks</h2>
        <Link className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline-offset-4 hover:underline"
          to={`/tasks?day=${today}`}>Plan today</Link>
      </div>
      {query.isPending ? <Loading>Loading tasks…</Loading>
        : query.error ? <p className="text-sm text-muted-foreground">Tasks could not be loaded.</p>
          : list.length ? (
            <ul>
              {list.map((task) => (
                <li key={task.id}>
                  <label className="flex min-h-11 cursor-pointer items-center gap-3">
                    <input type="checkbox" className="size-5 accent-primary" checked={task.status === 'done'}
                      onChange={(e) => action.mutate({ kind: 'done', id: task.id, done: e.target.checked })} />
                    <span className={cn(task.status === 'done' && 'text-muted-foreground line-through')}>{task.title}</span>
                  </label>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted-foreground">Nothing planned for today.</p>}
      {anyDayLeft > 0 && (
        <p className="text-sm text-muted-foreground">
          <Link className="underline" to="/tasks">{anyDayLeft} more this week</Link> without a day.
        </p>
      )}
      {board.needsDecision.length > 0 && (
        <p className="text-sm text-amber-800 dark:text-amber-200">
          <Link className="underline" to="/tasks">{board.needsDecision.length} unfinished from earlier weeks</Link> {board.needsDecision.length === 1 ? 'needs' : 'need'} a decision.
        </p>
      )}
      {action.error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">Not saved. {action.error.message}</p>}
    </section>
  )
}
