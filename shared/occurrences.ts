// Expands calendar events (including repeats and their exceptions) into dated occurrences.
// Shared by the browser app and the Worker, which uses it to send event reminders.
import { Temporal } from '@js-temporal/polyfill'
import { RRule } from 'rrule'
import type { CalendarEvent } from './schema'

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

export function addDays(date: string, days: number) {
  return Temporal.PlainDate.from(date).add({ days }).toString()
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
