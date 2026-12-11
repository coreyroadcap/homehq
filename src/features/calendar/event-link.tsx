import { Link } from 'react-router'
import type { Household, Member } from '@/features/household/household'
import { occurrenceTime, occurrenceUrl, type Occurrence } from './calendar'

export function CalendarEventLink({ occurrence, household, members, day, compact = false }: {
  occurrence: Occurrence; household: Household; members: Member[]; day?: string; compact?: boolean
}) {
  const assigned = new Set(occurrence.event.members.map(({ member_id }) => member_id))
  const names = members.filter(({ id }) => assigned.has(id)).map(({ display_name }) => display_name).join(', ')
  return (
    <Link to={occurrenceUrl(occurrence, day)}
      className="block min-h-11 break-words rounded border-l-4 bg-muted px-2 py-1.5 text-sm hover:underline"
      style={{ borderColor: occurrence.event.color ?? household.event_color }}>
      <span className="block font-medium">{occurrence.event.title}</span>
      <span className="block text-xs text-muted-foreground">
        {occurrenceTime(occurrence, household.time_zone)}
        {!compact && occurrence.event.location && ` · ${occurrence.event.location}`}
      </span>
      {!compact && names && <span className="block text-xs text-muted-foreground">{names}</span>}
    </Link>
  )
}
