import { useId, useState, type ComponentProps, type FormEvent } from 'react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { ErrorMessage, Loading } from '@/components/ui/async-state'
import { cn } from '@/lib/utils'
import { dateLabel } from '@/features/calendar/calendar'
import { useHousehold, useMembers, type Household, type Member } from '@/features/household/household'
import { nameFromEmail } from '@/features/questionnaire/questionnaire'
import { useToday } from '@/features/tasks/tasks'
import {
  dueState, dueThisWeek, intervalDays, intervalUnits, spreadDueDates,
  type Cadence, type IntervalUnit, type ItemInput, type MaintenanceData, type MaintenanceGroup, type MaintenanceItem,
} from '@shared/maintenance'
import { addDays } from '@shared/tasks'
import { ItemRow } from './item-row'
import { lastDoneLabel, useMaintenance, useMaintenanceAction, type MaintenanceAction } from './maintenance'

export function MaintenancePage() {
  const household = useHousehold()
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold sm:text-3xl">Maintenance</h1>
        <p className="text-muted-foreground">Routines that repeat, like filters or cleaning each bathroom. Check things off as you go so nothing piles up.</p>
      </header>
      {household.isPending ? <Loading>Loading the household…</Loading>
        : household.error ? <ErrorMessage message={`The household could not be loaded. ${household.error.message}`} retry={() => void household.refetch()} />
          : household.data?.setup_step !== 4 ? (
            <p>Finish <Link className="font-medium text-primary underline" to="/settings">household setup</Link> first.</p>
          ) : <Maintenance household={household.data} />}
    </div>
  )
}

interface Ctx {
  data: MaintenanceData
  today: string
  members: Member[]
  run: (action: MaintenanceAction, done?: () => void) => void
  open: string | null
  setOpen: (id: string | null) => void
}

const Secondary = ({ className, ...props }: ComponentProps<'button'>) =>
  <button type="button" className={cn('secondary', className)} {...props} />

function Maintenance({ household }: { household: Household }) {
  const query = useMaintenance(household.id)
  const members = useMembers(household.id)
  const action = useMaintenanceAction(household.id)
  const today = useToday(household.time_zone)
  const [open, setOpen] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)

  if (query.isPending) return <Loading>Loading maintenance…</Loading>
  if (query.error) return <ErrorMessage message={`Maintenance could not be loaded. ${query.error.message}`} retry={() => void query.refetch()} />

  const data = query.data
  const ctx: Ctx = {
    data, today, open, setOpen,
    members: (members.data ?? []).filter((m) => m.active),
    run: (next, done) => action.mutate(next, done ? { onSuccess: done } : undefined),
  }
  const due = dueThisWeek(data.items, today)
  const overdue = due.filter((i) => dueState(i, today) === 'overdue').length

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <p className="flex-1 text-sm text-muted-foreground">
          {due.length ? `${due.length} due by Saturday${overdue ? `, ${overdue} overdue` : ''}.` : 'Nothing due this week.'}
        </p>
        <Button onClick={() => setAdding(true)} disabled={adding}>Add routine</Button>
      </div>

      {adding && <RoutineEditor ctx={ctx} onDone={() => setAdding(false)} />}

      {data.groups.length === 0 && !adding && (
        <p className="panel text-muted-foreground">No routines yet. Add one, like “Bathrooms” with a line for each bathroom.</p>
      )}

      {data.groups.map((group) => <RoutineCard key={group.id} ctx={ctx} group={group} />)}

      {action.error && (
        <p role="alert" className="rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-900 dark:border-red-800 dark:bg-red-950 dark:text-red-100">
          Not saved. {action.error.message}
        </p>
      )}
    </div>
  )
}

function RoutineCard({ ctx, group }: { ctx: Ctx; group: MaintenanceGroup }) {
  const items = ctx.data.items.filter((i) => i.group_id === group.id)
  const [editing, setEditing] = useState(false)
  const [spreading, setSpreading] = useState(false)
  if (editing) return <RoutineEditor ctx={ctx} group={group} onDone={() => setEditing(false)} />
  const overdue = items.filter((i) => dueState(i, ctx.today) === 'overdue').length
  const soon = items.filter((i) => ['today', 'soon'].includes(dueState(i, ctx.today))).length
  const summary = [overdue && `${overdue} overdue`, soon && `${soon} due soon`].filter(Boolean).join(' · ')
  const start = addDays(ctx.today, 1)
  const spreadPreview = spreadDueDates(items, start)
  const span = items.length ? Math.min(...items.map((i) => intervalDays(i.interval_count, i.interval_unit))) : 0
  return (
    <section className="panel space-y-3" aria-labelledby={`routine-${group.id}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h2 id={`routine-${group.id}`} className="text-lg font-semibold">{group.title}</h2>
          <p className={cn('text-sm', overdue ? 'font-medium text-red-700 dark:text-red-300' : 'text-muted-foreground')}>
            {summary || (items.length ? 'All caught up' : 'No items yet')}
          </p>
          {group.notes && <p className="mt-1 text-sm whitespace-pre-line text-muted-foreground">{group.notes}</p>}
        </div>
        <Secondary className="shrink-0" onClick={() => setEditing(true)}>Edit<span className="sr-only"> {group.title}</span></Secondary>
      </div>

      {items.length > 0 && (
        <ul className="space-y-2">
          {items.map((item) => (
            <li key={item.id}>
              <ItemRow data={ctx.data} item={item} today={ctx.today} run={(a) => ctx.run(a)}
                expanded={ctx.open === item.id} onOpen={() => ctx.setOpen(ctx.open === item.id ? null : item.id)}>
                {ctx.open === item.id && <ItemDetail ctx={ctx} item={item} />}
              </ItemRow>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <AddItem ctx={ctx} group={group} items={items} />
        {items.length > 1 && !spreading && (
          <button type="button" className="min-h-11 text-sm font-medium text-primary underline-offset-4 hover:underline" onClick={() => setSpreading(true)}>
            Spread due dates out
          </button>
        )}
      </div>

      {items.length > 1 && spreading && (
        <div className="space-y-2 rounded-md bg-muted p-3 text-sm">
          <p>
            Space these {items.length} out across {span <= 7 ? `${span} days` : `about ${Math.round(span / 7)} weeks`}, starting tomorrow:{' '}
            {items.map((i) => `${i.title} ${dateLabel(spreadPreview.get(i.id)!, { weekday: 'short', month: 'short', day: 'numeric' })}`).join(', ')}.
          </p>
          <div className="flex gap-2">
            <Button onClick={() => ctx.run({ kind: 'spread', groupId: group.id, start }, () => setSpreading(false))}>Spread them out</Button>
            <Secondary onClick={() => setSpreading(false)}>Cancel</Secondary>
          </div>
        </div>
      )}
    </section>
  )
}

function RoutineEditor({ ctx, group, onDone }: { ctx: Ctx; group?: MaintenanceGroup; onDone: () => void }) {
  const [title, setTitle] = useState(group?.title ?? '')
  const [notes, setNotes] = useState(group?.notes ?? '')
  const [confirm, setConfirm] = useState(false)
  const ids = { title: useId(), notes: useId() }
  const count = group ? ctx.data.items.filter((i) => i.group_id === group.id).length : 0
  function submit(event: FormEvent) {
    event.preventDefault()
    ctx.run({ kind: 'save_group', group: { id: group?.id ?? crypto.randomUUID(), title: title.trim(), notes: notes.trim() || null } }, onDone)
  }
  return (
    <form onSubmit={submit} className="panel space-y-4 ring-2 ring-primary/40" aria-label={group ? `Edit ${group.title}` : 'New routine'}>
      <div className="field">
        <label htmlFor={ids.title}>Routine</label>
        <input id={ids.title} required maxLength={80} autoFocus={!group} value={title} placeholder="Bathrooms, HVAC, Kitchen…"
          onChange={(e) => setTitle(e.target.value)} className="control" />
      </div>
      <div className="field">
        <label htmlFor={ids.notes}>Notes <span className="font-normal text-muted-foreground">(optional)</span></label>
        <textarea id={ids.notes} rows={2} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} className="control" />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={!title.trim()}>Save</Button>
        <Secondary onClick={onDone}>Cancel</Secondary>
        {group && (confirm ? (
          <Button type="button" className="ml-auto bg-red-700 text-white hover:bg-red-800"
            onClick={() => ctx.run({ kind: 'delete_group', id: group.id }, onDone)}>
            Delete it{count ? ` and its ${count} ${count === 1 ? 'item' : 'items'}` : ''}
          </Button>
        ) : (
          <Button type="button" className="ml-auto bg-transparent text-red-700 hover:bg-muted dark:text-red-300" onClick={() => setConfirm(true)}>Delete</Button>
        ))}
      </div>
      {confirm && <p className="text-sm text-muted-foreground">This also removes the history of everything in it.</p>}
    </form>
  )
}

function IntervalFields({ count, unit, onCount, onUnit, idPrefix }: {
  count: string; unit: IntervalUnit; onCount: (v: string) => void; onUnit: (v: IntervalUnit) => void; idPrefix: string
}) {
  return (
    <div className="field">
      <span id={`${idPrefix}-label`}>Repeat every</span>
      <div className="grid grid-cols-[5rem_1fr] gap-2" role="group" aria-labelledby={`${idPrefix}-label`}>
        <input type="number" inputMode="numeric" min={1} max={365} required value={count} aria-label="How many"
          onChange={(e) => onCount(e.target.value)} className="control" />
        <select value={unit} aria-label="Days, weeks or months" onChange={(e) => onUnit(e.target.value as IntervalUnit)} className="control">
          {intervalUnits.map((u) => <option key={u.value} value={u.value}>{u.label}</option>)}
        </select>
      </div>
    </div>
  )
}

function AddItem({ ctx, group, items }: { ctx: Ctx; group: MaintenanceGroup; items: MaintenanceItem[] }) {
  const last = items.at(-1)
  const [title, setTitle] = useState('')
  const [count, setCount] = useState(String(last?.interval_count ?? 1))
  const [unit, setUnit] = useState<IntervalUnit>(last?.interval_unit ?? 'week')
  const [due, setDue] = useState(ctx.today)
  const [open, setOpen] = useState(false)
  const ids = { title: useId(), due: useId(), interval: useId() }
  function submit(event: FormEvent) {
    event.preventDefault()
    if (!title.trim()) return
    ctx.run({
      kind: 'save_item', item: {
        id: crypto.randomUUID(), group_id: group.id, title: title.trim(), notes: null, interval_count: Number(count) || 1,
        interval_unit: unit, cadence: 'from_done', next_due: due || null, last_done: null,
      },
    }, () => setTitle(''))
  }
  if (!open) return (
    <button type="button" className="min-h-11 text-sm font-medium text-primary underline-offset-4 hover:underline" onClick={() => setOpen(true)}>
      + Add to {group.title}
    </button>
  )
  return (
    <form onSubmit={submit} className="w-full space-y-3 rounded-md border border-dashed border-border p-3" aria-label={`Add to ${group.title}`}>
      <div className="field">
        <label htmlFor={ids.title}>Name</label>
        <input id={ids.title} autoFocus maxLength={120} value={title} placeholder={items.length ? `Like “${items[0].title}”` : 'What needs doing'}
          onChange={(e) => setTitle(e.target.value)} className="control" autoComplete="off" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <IntervalFields idPrefix={ids.interval} count={count} unit={unit} onCount={setCount} onUnit={setUnit} />
        <div className="field">
          <label htmlFor={ids.due}>First due</label>
          <input id={ids.due} type="date" value={due} onChange={(e) => setDue(e.target.value)} className="control" />
        </div>
      </div>
      <div className="flex gap-2">
        <Button type="submit" disabled={!title.trim()}>Add</Button>
        <Secondary onClick={() => setOpen(false)}>Done</Secondary>
      </div>
    </form>
  )
}

function ItemDetail({ ctx, item }: { ctx: Ctx; item: MaintenanceItem }) {
  const history = ctx.data.log.filter((e) => e.item_id === item.id)
  const [editing, setEditing] = useState(false)
  const [logging, setLogging] = useState(false)
  return (
    <div className="space-y-4 border-t border-border p-3">
      <p className="text-sm text-muted-foreground">{lastDoneLabel(item, ctx.today)}{item.notes ? ` · ${item.notes}` : ''}</p>
      <section className="space-y-1" aria-label={`History for ${item.title}`}>
        <h3 className="text-sm font-semibold">History</h3>
        {history.length ? (
          <ul className="divide-y divide-border text-sm">
            {history.slice(0, 8).map((entry, index) => {
              const who = ctx.members.find((m) => m.id === entry.done_by_member_id)?.display_name
                ?? (entry.recorded_by ? nameFromEmail(entry.recorded_by) : null)
              return (
                <li key={entry.id} className="flex items-start gap-2 py-1.5">
                  <div className="min-w-0 flex-1">
                    <span className="font-medium">{dateLabel(entry.done_on, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}</span>
                    {who && <span className="text-muted-foreground"> · {who}</span>}
                    {entry.notes && <span className="block text-muted-foreground">{entry.notes}</span>}
                  </div>
                  <button type="button" className="min-h-9 shrink-0 px-2 text-xs font-medium text-red-700 underline-offset-4 hover:underline dark:text-red-300"
                    onClick={() => ctx.run({ kind: 'delete_entry', id: entry.id })}>
                    {index === 0 ? 'Undo' : 'Remove'}<span className="sr-only"> entry from {entry.done_on}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        ) : <p className="text-sm text-muted-foreground">Nothing logged yet.</p>}
      </section>
      {logging && <LogForm ctx={ctx} item={item} onDone={() => setLogging(false)} />}
      {editing && <ItemEditor ctx={ctx} item={item} onDone={() => setEditing(false)} />}
      {!logging && !editing && (
        <div className="flex flex-wrap gap-2">
          <Secondary onClick={() => setLogging(true)}>Log another day or add notes</Secondary>
          <Secondary onClick={() => setEditing(true)}>Edit schedule</Secondary>
        </div>
      )}
    </div>
  )
}

function LogForm({ ctx, item, onDone }: { ctx: Ctx; item: MaintenanceItem; onDone: () => void }) {
  const [day, setDay] = useState(ctx.today)
  const [who, setWho] = useState('')
  const [notes, setNotes] = useState('')
  const ids = { day: useId(), who: useId(), notes: useId() }
  function submit(event: FormEvent) {
    event.preventDefault()
    ctx.run({
      kind: 'complete',
      entry: { id: crypto.randomUUID(), item_id: item.id, done_on: day, notes: notes.trim() || null, done_by_member_id: who || null },
    }, onDone)
  }
  return (
    <form onSubmit={submit} className="space-y-3" aria-label={`Log ${item.title}`}>
      <h3 className="text-sm font-semibold">Log it</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="field">
          <label htmlFor={ids.day}>Done on</label>
          <input id={ids.day} type="date" required max={ctx.today} value={day} onChange={(e) => setDay(e.target.value)} className="control" />
        </div>
        <div className="field">
          <label htmlFor={ids.who}>Who <span className="font-normal text-muted-foreground">(optional)</span></label>
          <select id={ids.who} value={who} onChange={(e) => setWho(e.target.value)} className="control">
            <option value="">Not saying</option>
            {ctx.members.map((m) => <option key={m.id} value={m.id}>{m.display_name}</option>)}
          </select>
        </div>
      </div>
      <div className="field">
        <label htmlFor={ids.notes}>Notes <span className="font-normal text-muted-foreground">(optional)</span></label>
        <input id={ids.notes} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} className="control" placeholder="Parts used, anything odd…" />
      </div>
      <div className="flex gap-2">
        <Button type="submit">Save to history</Button>
        <Secondary onClick={onDone}>Cancel</Secondary>
      </div>
    </form>
  )
}

function ItemEditor({ ctx, item, onDone }: { ctx: Ctx; item: MaintenanceItem; onDone: () => void }) {
  const [draft, setDraft] = useState<ItemInput>({
    id: item.id, group_id: item.group_id, title: item.title, notes: item.notes, interval_count: item.interval_count,
    interval_unit: item.interval_unit, cadence: item.cadence, next_due: item.next_due, last_done: item.last_done,
  })
  const [count, setCount] = useState(String(item.interval_count))
  const [confirm, setConfirm] = useState(false)
  const ids = { title: useId(), notes: useId(), next: useId(), last: useId(), group: useId(), interval: useId() }
  const set = (patch: Partial<ItemInput>) => setDraft((d) => ({ ...d, ...patch }))
  function submit(event: FormEvent) {
    event.preventDefault()
    ctx.run({ kind: 'save_item', item: { ...draft, interval_count: Number(count) || 1, notes: draft.notes?.trim() || null } }, onDone)
  }
  return (
    <form onSubmit={submit} className="space-y-3 rounded-md bg-muted/50 p-3" aria-label={`Edit ${item.title}`}>
      <div className="field">
        <label htmlFor={ids.title}>Name</label>
        <input id={ids.title} required maxLength={120} value={draft.title} onChange={(e) => set({ title: e.target.value })} className="control" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <IntervalFields idPrefix={ids.interval} count={count} unit={draft.interval_unit} onCount={setCount} onUnit={(u) => set({ interval_unit: u })} />
        <div className="field">
          <label htmlFor={ids.group}>Routine</label>
          <select id={ids.group} value={draft.group_id} onChange={(e) => set({ group_id: e.target.value })} className="control">
            {ctx.data.groups.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}
          </select>
        </div>
      </div>
      <fieldset className="space-y-1">
        <legend className="text-sm font-medium">Next date counts from</legend>
        {([['from_done', 'When it was actually done'], ['fixed', 'A fixed schedule (doing it late doesn’t shift it)']] as [Cadence, string][]).map(([value, label]) => (
          <label key={value} className="check">
            <input type="radio" name={`cadence-${item.id}`} checked={draft.cadence === value} onChange={() => set({ cadence: value })} />
            {label}
          </label>
        ))}
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="field">
          <label htmlFor={ids.next}>Next due</label>
          <input id={ids.next} type="date" value={draft.next_due ?? ''} onChange={(e) => set({ next_due: e.target.value || null })} className="control" />
          <span className="text-xs font-normal text-muted-foreground">Leave empty if you don’t know yet; nothing comes due until it’s set.</span>
        </div>
        <div className="field">
          <label htmlFor={ids.last}>Last done</label>
          <input id={ids.last} type="date" max={ctx.today} value={draft.last_done ?? ''} onChange={(e) => set({ last_done: e.target.value || null })} className="control" />
        </div>
      </div>
      <div className="field">
        <label htmlFor={ids.notes}>Notes <span className="font-normal text-muted-foreground">(optional)</span></label>
        <textarea id={ids.notes} rows={2} maxLength={2000} value={draft.notes ?? ''} onChange={(e) => set({ notes: e.target.value })}
          className="control" placeholder="Filter size, product, where it is…" />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={!draft.title.trim()}>Save</Button>
        <Secondary onClick={onDone}>Cancel</Secondary>
        {confirm ? (
          <Button type="button" className="ml-auto bg-red-700 text-white hover:bg-red-800"
            onClick={() => { ctx.setOpen(null); ctx.run({ kind: 'delete_item', id: item.id }) }}>
            Delete it and its history
          </Button>
        ) : (
          <Button type="button" className="ml-auto bg-transparent text-red-700 hover:bg-muted dark:text-red-300" onClick={() => setConfirm(true)}>Delete</Button>
        )}
      </div>
    </form>
  )
}
