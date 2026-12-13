import { useId, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { dateLabel } from '@/features/calendar/calendar'
import { nameFromEmail } from '@/features/questionnaire/questionnaire'
import {
  assetCategories, combinedState, currentMeter, meterLabel, meterUnits,
  type Asset, type AssetCategory, type AssetInput, type MeterUnit, type ReadingKind,
} from '@shared/maintenance'
import { ItemRow } from './item-row'
import { Secondary, type Ctx } from './maintenance-page'
import { ScheduleFields } from './schedule-fields'
import { firstSeasonalDue, scheduleInput, type ScheduleDraft } from './maintenance'

/** Things in and around the house (systems, appliances, vehicles, equipment) with meters and the maintenance that looks after them. */
export function AssetsView({ ctx }: { ctx: Ctx }) {
  const [adding, setAdding] = useState(false)
  const { assets } = ctx.data
  const groups = assetCategories.map((c) => ({ ...c, assets: assets.filter((a) => a.category === c.value) })).filter((g) => g.assets.length)
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <p className="flex-1 text-sm text-muted-foreground">House systems, vehicles and equipment: model and serial, meter readings, and their upkeep.</p>
        <Button onClick={() => setAdding(true)} disabled={adding}>Add a thing</Button>
      </div>
      {adding && <AssetEditor ctx={ctx} onDone={() => setAdding(false)} />}
      {!assets.length && !adding && (
        <p className="panel text-muted-foreground">Nothing yet. Add the water heater, the well pump, a car or the mower to keep its details and service in one place.</p>
      )}
      {groups.map((group) => (
        <section key={group.value} className="space-y-2" aria-labelledby={`cat-${group.value}`}>
          <h2 id={`cat-${group.value}`} className="flex items-baseline gap-2 text-lg font-semibold">
            {group.label} <span className="text-sm font-normal text-muted-foreground">{group.assets.length}</span>
          </h2>
          <ul className="space-y-3">{group.assets.map((a) => <li key={a.id}><AssetCard ctx={ctx} asset={a} /></li>)}</ul>
        </section>
      ))}
    </div>
  )
}

function AssetCard({ ctx, asset }: { ctx: Ctx; asset: Asset }) {
  const [editing, setEditing] = useState(false)
  const [open, setOpen] = useState(false)
  const [reading, setReading] = useState(false)
  const [addingItem, setAddingItem] = useState(false)
  if (editing) return <AssetEditor ctx={ctx} asset={asset} onDone={() => setEditing(false)} />
  const meter = asset.meter_unit ? currentMeter(ctx.data.readings, asset.id) : null
  const readings = ctx.data.readings.filter((r) => r.asset_id === asset.id)
  const items = ctx.data.items.filter((i) => i.asset_id === asset.id)
  const groups = new Map(ctx.data.groups.map((g) => [g.id, g.title]))
  const overdue = items.filter((i) => combinedState(i, ctx.today, meter) === 'overdue').length
  const sub = [asset.location, asset.make_model].filter(Boolean).join(' · ')
  const lastRead = readings[0]
  return (
    <article className="panel space-y-3">
      <div className="flex items-start justify-between gap-3">
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="min-h-11 min-w-0 flex-1 text-left">
          <h3 className="font-semibold">{asset.name}</h3>
          {sub && <p className="text-sm text-muted-foreground">{sub}</p>}
          {overdue > 0 && <p className="text-sm font-medium text-red-700 dark:text-red-300">{overdue} overdue</p>}
        </button>
        <Secondary className="shrink-0" onClick={() => setEditing(true)}>Edit<span className="sr-only"> {asset.name}</span></Secondary>
      </div>

      {asset.meter_unit && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md bg-muted px-3 py-2">
          <p className="flex-1 text-sm">
            <span className="text-lg font-semibold tabular-nums">{meter === null ? 'No reading yet' : meterLabel(meter, asset.meter_unit)}</span>
            {lastRead && <span className="block text-xs text-muted-foreground">Last logged {dateLabel(lastRead.read_on, { month: 'short', day: 'numeric' })}</span>}
          </p>
          {!reading && <Secondary className="min-h-10" onClick={() => setReading(true)}>{asset.meter_unit === 'hours' ? 'Log hours' : 'Add reading'}</Secondary>}
        </div>
      )}
      {reading && asset.meter_unit && <ReadingForm ctx={ctx} asset={asset} unit={asset.meter_unit} current={meter} onDone={() => setReading(false)} />}

      <div className="space-y-2">
        <h4 className="text-sm font-semibold">Maintenance</h4>
        {items.length ? (
          <ul className="space-y-2">
            {items.map((item) => (
              <li key={item.id}>
                <ItemRow data={ctx.data} item={item} today={ctx.today} run={(a) => ctx.run(a)} groupTitle={groups.get(item.group_id)} />
              </li>
            ))}
          </ul>
        ) : !addingItem && <p className="text-sm text-muted-foreground">Nothing scheduled for it yet.</p>}
        {addingItem ? <AddAssetItem ctx={ctx} asset={asset} onDone={() => setAddingItem(false)} />
          : <button type="button" className="min-h-11 text-sm font-medium text-primary underline-offset-4 hover:underline" onClick={() => setAddingItem(true)}>+ Schedule maintenance</button>}
      </div>

      {open && (
        <div className="space-y-3 border-t border-border pt-3 text-sm">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
            <dt className="text-muted-foreground">Kind</dt><dd>{assetCategories.find((c) => c.value === asset.category)!.label}</dd>
            {asset.make_model && <><dt className="text-muted-foreground">Make / model</dt><dd>{asset.make_model}</dd></>}
            {asset.serial && <><dt className="text-muted-foreground">Serial</dt><dd className="break-all">{asset.serial}</dd></>}
            {asset.location && <><dt className="text-muted-foreground">Where</dt><dd>{asset.location}</dd></>}
          </dl>
          {asset.notes && <p className="whitespace-pre-line">{asset.notes}</p>}
          {asset.meter_unit && (
            <section className="space-y-1" aria-label={`${asset.name} readings`}>
              <h4 className="font-semibold">Readings</h4>
              {readings.length ? (
                <ul className="divide-y divide-border">
                  {readings.slice(0, 8).map((r) => (
                    <li key={r.id} className="flex items-start gap-2 py-1.5">
                      <div className="min-w-0 flex-1">
                        <span className="font-medium">{r.kind === 'usage' ? '+' : ''}{meterLabel(r.value, asset.meter_unit!)}</span>
                        <span className="text-muted-foreground"> · {dateLabel(r.read_on, { month: 'short', day: 'numeric', year: 'numeric' })}
                          {r.recorded_by ? ` · ${nameFromEmail(r.recorded_by)}` : ''}</span>
                        {r.notes && <span className="block text-muted-foreground">{r.notes}</span>}
                      </div>
                      <button type="button" className="min-h-9 shrink-0 px-2 text-xs font-medium text-red-700 underline-offset-4 hover:underline dark:text-red-300"
                        onClick={() => ctx.run({ kind: 'delete_reading', id: r.id })}>Remove<span className="sr-only"> reading from {r.read_on}</span></button>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-muted-foreground">No readings yet.</p>}
            </section>
          )}
          <p className="text-xs text-muted-foreground">Check specs and part numbers against the manufacturer before relying on them.</p>
        </div>
      )}
      {!open && (asset.serial || asset.notes || readings.length > 0) && (
        <button type="button" className="min-h-11 text-sm font-medium text-primary underline-offset-4 hover:underline" onClick={() => setOpen(true)}>
          Details{readings.length ? ' and readings' : ''}
        </button>
      )}
    </article>
  )
}

function ReadingForm({ ctx, asset, unit, current, onDone }: { ctx: Ctx; asset: Asset; unit: MeterUnit; current: number | null; onDone: () => void }) {
  // Equipment logged by hours used keeps that habit; anything with a real meter defaults to a reading.
  const lastKind = ctx.data.readings.find((r) => r.asset_id === asset.id)?.kind
  const [kind, setKind] = useState<ReadingKind>(unit === 'hours' && (current === null || lastKind === 'usage') ? 'usage' : 'reading')
  const [value, setValue] = useState('')
  const [day, setDay] = useState(ctx.today)
  const ids = { value: useId(), day: useId() }
  const label = meterUnits.find((u) => u.value === unit)!.label
  function submit(event: FormEvent) {
    event.preventDefault()
    ctx.run({ kind: 'add_reading', reading: { id: crypto.randomUUID(), asset_id: asset.id, read_on: day, kind, value: Number(value), notes: null } }, onDone)
  }
  return (
    <form onSubmit={submit} className="space-y-3 rounded-md border border-dashed border-border p-3" aria-label={`New reading for ${asset.name}`}>
      {unit === 'hours' && (
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Kind of entry">
          {([['usage', 'Hours used'], ['reading', 'Meter shows']] as const).map(([value, text]) => (
            <button key={value} type="button" role="radio" aria-checked={kind === value} onClick={() => setKind(value)}
              className={cn('min-h-11 rounded-md border text-sm font-medium', kind === value ? 'border-primary bg-primary/10' : 'border-input bg-background')}>
              {text}
            </button>
          ))}
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        <div className="field">
          <label htmlFor={ids.value}>{kind === 'usage' ? `${label[0].toUpperCase()}${label.slice(1)} used` : `Meter (${label})`}</label>
          <input id={ids.value} type="number" inputMode="decimal" min={0} step="any" required autoFocus value={value}
            placeholder={current !== null && kind === 'reading' ? String(current) : undefined}
            onChange={(e) => setValue(e.target.value)} className="control" />
        </div>
        <div className="field">
          <label htmlFor={ids.day}>Date</label>
          <input id={ids.day} type="date" required max={ctx.today} value={day} onChange={(e) => setDay(e.target.value)} className="control" />
        </div>
      </div>
      {kind === 'reading' && current !== null && value && Number(value) < current && (
        <p className="text-sm text-amber-800 dark:text-amber-200">That’s lower than the last reading ({meterLabel(current, unit)}). Save anyway if the meter was reset or replaced.</p>
      )}
      <div className="flex gap-2">
        <Button type="submit" disabled={!value}>Save</Button>
        <Secondary onClick={onDone}>Cancel</Secondary>
      </div>
    </form>
  )
}

function AssetEditor({ ctx, asset, onDone }: { ctx: Ctx; asset?: Asset; onDone: () => void }) {
  const [draft, setDraft] = useState<AssetInput>(() => asset ? {
    id: asset.id, name: asset.name, category: asset.category, location: asset.location, make_model: asset.make_model,
    serial: asset.serial, notes: asset.notes, meter_unit: asset.meter_unit,
  } : { id: crypto.randomUUID(), name: '', category: 'house_system', location: null, make_model: null, serial: null, notes: null, meter_unit: null })
  const [confirm, setConfirm] = useState(false)
  const ids = { name: useId(), category: useId(), location: useId(), model: useId(), serial: useId(), notes: useId(), meter: useId() }
  const set = (patch: Partial<AssetInput>) => setDraft((d) => ({ ...d, ...patch }))
  const linked = asset ? ctx.data.items.filter((i) => i.asset_id === asset.id).length : 0
  function submit(event: FormEvent) {
    event.preventDefault()
    ctx.run({ kind: 'save_asset', asset: draft }, onDone)
  }
  function category(value: AssetCategory) {
    // Vehicles usually count miles and equipment hours; only suggested for a new thing without a meter set.
    const meter = !asset && !draft.meter_unit ? (value === 'vehicle' ? 'miles' : value === 'equipment' ? 'hours' : null) : draft.meter_unit
    set({ category: value, meter_unit: meter })
  }
  return (
    <form onSubmit={submit} className="panel space-y-4 ring-2 ring-primary/40" aria-label={asset ? `Edit ${asset.name}` : 'New thing'}>
      <div className="field">
        <label htmlFor={ids.name}>Name</label>
        <input id={ids.name} required autoFocus={!asset} maxLength={80} value={draft.name} placeholder="Water heater, Silverado, Zero-turn…"
          onChange={(e) => set({ name: e.target.value })} className="control" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="field">
          <label htmlFor={ids.category}>Kind</label>
          <select id={ids.category} value={draft.category} onChange={(e) => category(e.target.value as AssetCategory)} className="control">
            {assetCategories.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor={ids.meter}>Meter</label>
          <select id={ids.meter} value={draft.meter_unit ?? ''} onChange={(e) => set({ meter_unit: (e.target.value || null) as MeterUnit | null })} className="control">
            <option value="">No meter</option>
            {meterUnits.map((u) => <option key={u.value} value={u.value}>{u.label[0].toUpperCase() + u.label.slice(1)}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor={ids.location}>Where <span className="font-normal text-muted-foreground">(optional)</span></label>
          <input id={ids.location} maxLength={80} value={draft.location ?? ''} placeholder="Basement, garage, barn…" onChange={(e) => set({ location: e.target.value })} className="control" />
        </div>
        <div className="field">
          <label htmlFor={ids.model}>Make and model <span className="font-normal text-muted-foreground">(optional)</span></label>
          <input id={ids.model} maxLength={120} value={draft.make_model ?? ''} onChange={(e) => set({ make_model: e.target.value })} className="control" />
        </div>
        <div className="field sm:col-span-2">
          <label htmlFor={ids.serial}>Serial number <span className="font-normal text-muted-foreground">(optional)</span></label>
          <input id={ids.serial} maxLength={80} value={draft.serial ?? ''} autoCapitalize="characters" onChange={(e) => set({ serial: e.target.value })} className="control" />
        </div>
      </div>
      <div className="field">
        <label htmlFor={ids.notes}>Specs and notes <span className="font-normal text-muted-foreground">(optional)</span></label>
        <textarea id={ids.notes} rows={3} maxLength={4000} value={draft.notes ?? ''} placeholder="Capacity, filter sizes, oil type, install date, manual link…"
          onChange={(e) => set({ notes: e.target.value })} className="control" />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={!draft.name.trim()}>Save</Button>
        <Secondary onClick={onDone}>Cancel</Secondary>
        {asset && (confirm ? (
          <Button type="button" className="ml-auto bg-red-700 text-white hover:bg-red-800" onClick={() => ctx.run({ kind: 'delete_asset', id: asset.id }, onDone)}>
            Yes, delete it
          </Button>
        ) : (
          <Button type="button" className="ml-auto bg-transparent text-red-700 hover:bg-muted dark:text-red-300" onClick={() => setConfirm(true)}>Delete</Button>
        ))}
      </div>
      {confirm && <p className="text-sm text-muted-foreground">Its readings go too.{linked ? ` Its ${linked} maintenance ${linked === 1 ? 'item stays' : 'items stay'} in their routines.` : ''}</p>}
    </form>
  )
}

const NEW = '__new'

function AddAssetItem({ ctx, asset, onDone }: { ctx: Ctx; asset: Asset; onDone: () => void }) {
  const sameName = ctx.data.groups.find((g) => g.title.toLowerCase() === asset.name.toLowerCase())
  const [title, setTitle] = useState('')
  const [group, setGroup] = useState(sameName?.id ?? NEW)
  const [schedule, setSchedule] = useState<ScheduleDraft>({ mode: 'interval', count: '6', unit: 'month', months: [], day: '1' })
  const [usage, setUsage] = useState('')
  const [lastMeter, setLastMeter] = useState(() => {
    const m = asset.meter_unit ? currentMeter(ctx.data.readings, asset.id) : null
    return m === null ? '' : String(m)
  })
  const [due, setDue] = useState('')
  const change = (patch: Partial<ScheduleDraft>) => {
    const next = { ...schedule, ...patch }
    setSchedule(next)
    if (next.mode === 'season') setDue(firstSeasonalDue(next, ctx.today) ?? '')
  }
  const ids = { title: useId(), group: useId(), usage: useId(), last: useId(), due: useId() }
  const meterName = asset.meter_unit ? meterUnits.find((u) => u.value === asset.meter_unit)!.label : null
  function submit(event: FormEvent) {
    event.preventDefault()
    const groupId = group === NEW ? crypto.randomUUID() : group
    const save = () => ctx.run({
      kind: 'save_item', item: {
        id: crypto.randomUUID(), group_id: groupId, title: title.trim(), notes: null, ...scheduleInput(schedule),
        cadence: 'from_done', next_due: due || null, last_done: null, asset_id: asset.id,
        usage_interval: meterName && usage.trim() ? Number(usage) : null,
        last_done_meter: meterName && usage.trim() && lastMeter.trim() ? Number(lastMeter) : null,
      },
    }, onDone)
    if (group === NEW) ctx.run({ kind: 'save_group', group: { id: groupId, title: asset.name, notes: null } }, save)
    else save()
  }
  return (
    <form onSubmit={submit} className="space-y-3 rounded-md border border-dashed border-border p-3" aria-label={`Schedule maintenance for ${asset.name}`}>
      <div className="field">
        <label htmlFor={ids.title}>What needs doing</label>
        <input id={ids.title} required autoFocus maxLength={120} value={title} placeholder="Change oil, flush tank, sharpen blades…"
          onChange={(e) => setTitle(e.target.value)} className="control" />
      </div>
      <ScheduleFields value={schedule} onChange={change} />
      <div className="grid gap-3 sm:grid-cols-2">
        {meterName && (
          <div className="field">
            <label htmlFor={ids.usage}>Or every ({meterName})</label>
            <input id={ids.usage} type="number" inputMode="decimal" min={0} step="any" value={usage} placeholder="Optional"
              onChange={(e) => setUsage(e.target.value)} className="control" />
          </div>
        )}
        {meterName && usage && (
          <div className="field">
            <label htmlFor={ids.last}>{meterName[0].toUpperCase() + meterName.slice(1)} at last service</label>
            <input id={ids.last} type="number" inputMode="decimal" min={0} step="any" value={lastMeter} placeholder="Unknown"
              onChange={(e) => setLastMeter(e.target.value)} className="control" />
          </div>
        )}
        <div className="field">
          <label htmlFor={ids.due}>Next due <span className="font-normal text-muted-foreground">(if you know)</span></label>
          <input id={ids.due} type="date" value={due} onChange={(e) => setDue(e.target.value)} className="control" />
        </div>
        <div className="field">
          <label htmlFor={ids.group}>Routine</label>
          <select id={ids.group} value={group} onChange={(e) => setGroup(e.target.value)} className="control">
            {!sameName && <option value={NEW}>New routine: {asset.name}</option>}
            {ctx.data.groups.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}
          </select>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">Leave the next due date and last-service reading empty if you don’t know them: nothing comes due until a baseline is set.</p>
      <div className="flex gap-2">
        <Button type="submit" disabled={!title.trim() || (schedule.mode === 'season' && !schedule.months.length)}>Add</Button>
        <Secondary onClick={onDone}>Cancel</Secondary>
      </div>
    </form>
  )
}
