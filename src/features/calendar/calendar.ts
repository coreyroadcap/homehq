import { Temporal } from '@js-temporal/polyfill'
import { RRule } from 'rrule'
import { useQuery } from '@tanstack/react-query'
import { apiGet } from '@/lib/api'
import type { CalendarEvent } from '@shared/schema'
import { formatTime } from '@/lib/time-format'

export type { CalendarEvent, Scope } from '@shared/schema'
export type Occurrence = {
  event: CalendarEvent
  originalStart: string
  seriesId: string
  start: string
  end: string
  firstDay: string
  endDay: string
  startInstant: Temporal.Instant
}

export const calendarKey = (householdId: string) => ['calendar', householdId] as const

export function useCalendarEvents(householdId: string) {
  return useQuery({
    queryKey: calendarKey(householdId),
    queryFn: () => apiGet<CalendarEvent[]>(`households/${encodeURIComponent(householdId)}/events`),
  })
}

export function addDays(date: string, days: number) {
  return Temporal.PlainDate.from(date).add({ days }).toString()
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

export function wallTime(value: string) {
  return Temporal.PlainDateTime.from(value).toString({ smallestUnit: 'second' })
}

export function wallInstant(value: string, zone: string) {
  return Temporal.PlainDateTime.from(value).toZonedDateTime(zone, { disambiguation: 'later' }).toInstant()
}

export function scheduledEnd(event: CalendarEvent, start: string) {
  const duration = Temporal.PlainDateTime.from(event.start_wall).until(event.end_wall, { largestUnit: 'day' })
  return Temporal.PlainDateTime.from(start).add(duration).toString({ smallestUnit: 'second' })
}

function floating(value: string) {
  return new Date(`${wallTime(value)}Z`)
}

function displayRanges(event: CalendarEvent, start: string, end: string, displayZone: string) {
  const startInstant = wallInstant(start, event.time_zone)
  if (event.all_day) return { firstDay: start.slice(0, 10), endDay: end.slice(0, 10), startInstant }
  const localStart = startInstant.toZonedDateTimeISO(displayZone)
  let endInstant = wallInstant(end, event.time_zone)
  if (Temporal.Instant.compare(startInstant, endInstant) >= 0) {
    // If daylight saving collapsed the nominal range, preserve the wall duration.
    const wallMinutes = Temporal.PlainDateTime.from(start).until(end).total('minutes')
    endInstant = startInstant.add({ seconds: Math.round(wallMinutes * 60) })
  }
  const lastInstant = endInstant.subtract({ nanoseconds: 1 })
  const endDay = lastInstant.toZonedDateTimeISO(displayZone).toPlainDate().add({ days: 1 })
  return { firstDay: localStart.toPlainDate().toString(), endDay: endDay.toString(), startInstant }
}

export function eventOccurrences(events: CalendarEvent[], from: string, to: string, displayZone: string): Occurrence[] {
  const occurrences: Occurrence[] = []
  const originalByOverride = new Map<string, { seriesId: string; originalStart: string }>()
  for (const event of events) {
    for (const exception of event.exceptions) {
      if (exception.override_event_id) originalByOverride.set(exception.override_event_id, {
        seriesId: event.id, originalStart: wallTime(exception.original_start),
      })
    }
  }

  for (const event of events) {
    const original = originalByOverride.get(event.id)
    const start = wallTime(event.start_wall)
    let starts = [start]
    if (event.recurrence_rule) {
      const duration = Temporal.PlainDateTime.from(start).until(event.end_wall, { largestUnit: 'day' })
      const rule = new RRule({ ...RRule.parseString(event.recurrence_rule), dtstart: floating(start) })
      const firstPossible = addDays(from, -duration.days - 2)
      const suppressed = new Set(event.exceptions.map((exception) => wallTime(exception.original_start)))
      const stop = event.recurrence_stop ? wallTime(event.recurrence_stop) : null
      starts = rule.between(floating(`${firstPossible}T00:00`), floating(`${addDays(to, 2)}T00:00`), true)
        .map((date) => date.toISOString().slice(0, 19))
        .filter((date) => (!stop || date < stop) && !suppressed.has(date))
    }
    for (const start of starts) {
      const end = scheduledEnd(event, start)
      const dates = displayRanges(event, start, end, displayZone)
      if (dates.firstDay < to && dates.endDay > from) occurrences.push({
        event, start, end, ...dates,
        seriesId: original?.seriesId ?? event.id, originalStart: original?.originalStart ?? start,
      })
    }
  }
  return occurrences.sort((left, right) => Temporal.Instant.compare(left.startInstant, right.startInstant)
    || left.event.title.localeCompare(right.event.title) || left.event.id.localeCompare(right.event.id))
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
