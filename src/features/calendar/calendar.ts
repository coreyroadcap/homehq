import { Temporal } from '@js-temporal/polyfill'
import { useQuery } from '@tanstack/react-query'
import { apiGet } from '@/lib/api'
import type { CalendarEvent } from '@shared/schema'
import { formatTime } from '@/lib/time-format'
import { addDays, wallInstant, type Occurrence } from '@shared/occurrences'

export type { CalendarEvent, Scope } from '@shared/schema'
export { addDays, eventOccurrences, scheduledEnd, wallInstant, wallTime, type Occurrence } from '@shared/occurrences'

export const calendarKey = (householdId: string) => ['calendar', householdId] as const

export function useCalendarEvents(householdId: string) {
  return useQuery({
    queryKey: calendarKey(householdId),
    queryFn: () => apiGet<CalendarEvent[]>(`households/${encodeURIComponent(householdId)}/events`),
  })
}

export function weekStart(date: string) {
  const day = Temporal.PlainDate.from(date)
  return day.subtract({ days: day.dayOfWeek % 7 }).toString()
}

export function monthWindow(month: string) {
  const first = Temporal.PlainYearMonth.from(month).toPlainDate({ day: 1 })
  const from = weekStart(first.toString())
  const last = first.add({ months: 1 }).subtract({ days: 1 })
  return { from, to: addDays(weekStart(last.toString()), 7) }
}

export function dateLabel(day: string, options: Intl.DateTimeFormatOptions = { dateStyle: 'full' }) {
  return new Intl.DateTimeFormat(undefined, { ...options, timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`))
}

export function occurrenceUrl(occurrence: Occurrence, day?: string) {
  const params = new URLSearchParams({
    event: occurrence.seriesId, occurrence: occurrence.originalStart, date: day ?? occurrence.firstDay,
  })
  return `/calendar?${params}`
}

export function occurrenceTime(occurrence: Occurrence, timeZone: string) {
  return occurrence.event.all_day ? 'All day' : formatTime(occurrence.startInstant.epochMilliseconds, timeZone)
}

/**
 * Where a timed occurrence sits relative to `now`: already over, happening now, or still ahead.
 * All-day events are never "ended" or "now"; they stay on their day.
 */
export type OccurrencePhase = 'all-day' | 'ended' | 'now' | 'ahead'

export function occurrencePhase(occurrence: Occurrence, now: Temporal.Instant): OccurrencePhase {
  if (occurrence.event.all_day) return 'all-day'
  const end = wallInstant(occurrence.end, occurrence.event.time_zone)
  if (Temporal.Instant.compare(end, now) <= 0) return 'ended'
  return Temporal.Instant.compare(occurrence.startInstant, now) <= 0 ? 'now' : 'ahead'
}

export function occurrenceIdentity(occurrence: Occurrence) {
  return `${occurrence.seriesId}-${occurrence.originalStart}`
}
