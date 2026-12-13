import { useId } from 'react'
import { cn } from '@/lib/utils'
import { intervalUnits, monthNames, seasonMonths, type IntervalUnit } from '@shared/maintenance'
import type { ScheduleDraft } from './maintenance'

/** Repeat every N days/weeks/months, or seasonally in chosen months each year. */
export function ScheduleFields({ value, onChange }: { value: ScheduleDraft; onChange: (patch: Partial<ScheduleDraft>) => void }) {
  const id = useId()
  const toggle = (month: number) => onChange({
    months: value.months.includes(month) ? value.months.filter((m) => m !== month) : [...value.months, month].sort((a, b) => a - b),
  })
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">Repeats</legend>
      <div className="grid grid-cols-2 gap-1 rounded-lg border border-border bg-muted p-1" role="radiogroup" aria-label="Kind of schedule">
        {([['interval', 'Every so often'], ['season', 'Seasonal']] as const).map(([mode, label]) => (
          <button key={mode} type="button" role="radio" aria-checked={value.mode === mode} onClick={() => onChange({ mode })}
            className={cn('min-h-10 rounded-md text-sm font-medium text-muted-foreground', value.mode === mode && 'bg-card text-foreground shadow-sm')}>
            {label}
          </button>
        ))}
      </div>
      {value.mode === 'interval' ? (
        <div className="grid grid-cols-[auto_5rem_1fr] items-center gap-2">
          <span className="text-sm">Every</span>
          <input type="number" inputMode="numeric" min={1} max={365} required value={value.count} aria-label="How many"
            onChange={(e) => onChange({ count: e.target.value })} className="control" />
          <select value={value.unit} aria-label="Days, weeks or months" onChange={(e) => onChange({ unit: e.target.value as IntervalUnit })} className="control">
            {intervalUnits.map((u) => <option key={u.value} value={u.value}>{u.label}</option>)}
          </select>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-1.5" aria-label="Season shortcuts">
            {seasonMonths.map((s) => (
              <button key={s.label} type="button" aria-pressed={value.months.includes(s.month)} onClick={() => toggle(s.month)}
                className={cn('min-h-9 rounded-full border px-3 text-sm', value.months.includes(s.month) ? 'border-primary bg-primary/10 font-medium' : 'border-input bg-background')}>
                {s.label} <span className="text-xs text-muted-foreground">({monthNames[s.month - 1]})</span>
              </button>
            ))}
          </div>
          <div className="grid grid-cols-6 gap-1" role="group" aria-label="Months">
            {monthNames.map((name, index) => {
              const month = index + 1
              const on = value.months.includes(month)
              return (
                <button key={name} type="button" aria-pressed={on} onClick={() => toggle(month)}
                  className={cn('min-h-10 rounded-md border text-sm', on ? 'border-primary bg-primary text-primary-foreground font-medium' : 'border-input bg-background')}>
                  {name}
                </button>
              )
            })}
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor={`${id}-day`} className="text-sm">On day</label>
            <input id={`${id}-day`} type="number" inputMode="numeric" min={1} max={31} value={value.day}
              onChange={(e) => onChange({ day: e.target.value })} className="control w-20" />
            <span className="text-xs text-muted-foreground">of each chosen month</span>
          </div>
          {!value.months.length && <p className="text-sm text-amber-800 dark:text-amber-200">Pick at least one month.</p>}
        </div>
      )}
    </fieldset>
  )
}

