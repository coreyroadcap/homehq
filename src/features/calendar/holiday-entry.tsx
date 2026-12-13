import { holidayLabel, type Holiday } from '@shared/holidays'

/** A federal holiday on the calendar: read-only, so it is plain text rather than a link to the event editor. */
export function HolidayEntry({ holiday, compact = false }: { holiday: Holiday; compact?: boolean }) {
  return (
    <div className="flex min-h-11 items-center gap-2 break-words rounded border border-dashed border-border px-2 py-1.5 text-sm">
      {!compact && <span aria-hidden="true">🇺🇸</span>}
      <span className="min-w-0">
        <span className="block font-medium">{holidayLabel(holiday)}</span>
        {!compact && <span className="block text-xs text-muted-foreground">{holiday.observed ? 'Federal holiday, observed' : 'Federal holiday'}</span>}
      </span>
    </div>
  )
}
