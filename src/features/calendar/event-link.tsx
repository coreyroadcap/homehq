import { Link } from 'react-router'
import type { Household, Member } from '@/features/household/household'
import { formatTime } from '@/lib/time-format'
import { occurrenceTime, occurrenceUrl, wallInstant, type Occurrence } from './calendar'

export function CalendarEventLink({ occurrence, household, members, day, compact = false, inProgress = false }: {
  occurrence: Occurrence; household: Household; members: Member[]; day?: string; compact?: boolean
  /** Marks a timed event that has started and not yet ended, and shows when it ends. */
  inProgress?: boolean
}) {
  const assigned = new Set(occurrence.event.members.map(({ member_id }) => member_id))
  const names = members.filter(({ id }) => assigned.has(id)).map(({ display_name }) => display_name).join(', ')
  const until = inProgress
    ? formatTime(wallInstant(occurrence.end, occurrence.event.time_zone).epochMilliseconds, household.time_zone)
    : null
  return (
    <Link to={occurrenceUrl(occurrence, day)}
      className={`block min-h-11 break-words rounded border-l-4 px-2 py-1.5 text-sm hover:underline ${inProgress ? 'bg-primary/10 ring-1 ring-primary/40' : 'bg-muted'}`}
      style={{ borderColor: occurrence.event.color ?? household.event_color }}
      aria-label={inProgress ? `${occurrence.event.title}, happening now until ${until}` : undefined}>
      <span className="flex items-start justify-between gap-2">
        <span className="font-medium">{occurrence.event.title}</span>
        {inProgress && <span className="shrink-0 rounded-full bg-primary px-1.5 py-0.5 text-[0.65rem] font-semibold uppercase leading-none tracking-wide text-primary-foreground">Now</span>}
      </span>
      <span className="block text-xs text-muted-foreground">
        {inProgress ? `Until ${until}` : occurrenceTime(occurrence, household.time_zone)}
        {!compact && occurrence.event.location && ` · ${occurrence.event.location}`}
      </span>
      {!compact && names && <span className="block text-xs text-muted-foreground">{names}</span>}
    </Link>
  )
}
