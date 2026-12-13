import { describe, expect, it } from 'vitest'
import { Temporal } from '@js-temporal/polyfill'
import { eventOccurrences, monthWindow, occurrencePhase, occurrenceTime, weekStart, type CalendarEvent } from './calendar'

const timeZone = 'America/New_York'
const original: CalendarEvent = {
  id: 'series', household_id: 'home', title: 'Family activity', description: null, location: null,
  created_at: '', updated_at: '', created_by: null, color: null, time_zone: timeZone, all_day: false,
  start_wall: '2026-03-01T09:30:00', end_wall: '2026-03-01T10:30:00',
  start_at: '2026-03-01T14:30:00Z', end_at: '2026-03-01T15:30:00Z',
  start_date: '2026-03-01', end_date: '2026-03-02', recurrence_rule: 'FREQ=WEEKLY',
  recurrence_stop: null, members: [], reminder: null, exceptions: [],
}

describe('calendar windows', () => {
  it('starts the week on Sunday', () => {
    expect(weekStart('2026-03-01')).toBe('2026-03-01')
    expect(weekStart('2026-03-02')).toBe('2026-03-01')
    expect(weekStart('2026-02-28')).toBe('2026-02-22')
    expect(monthWindow('2026-03')).toEqual({ from: '2026-03-01', to: '2026-04-05' })
  })

  it('keeps the same wall time across spring daylight saving', () => {
    const items = eventOccurrences([original], '2026-03-01', '2026-03-10', timeZone)
    expect(items.map(({ startInstant }) => startInstant.toString())).toEqual(['2026-03-01T14:30:00Z', '2026-03-08T13:30:00Z'])
    expect(occurrenceTime(items[0], timeZone)).toBe(occurrenceTime(items[1], timeZone))
  })

  it('keeps wall time across the autumn offset change', () => {
    const series = { ...original, start_wall: '2026-10-25T09:30:00', end_wall: '2026-10-25T10:30:00' }
    expect(eventOccurrences([series], '2026-10-25', '2026-11-03', timeZone)
      .map(({ startInstant }) => startInstant.toString())).toEqual(['2026-10-25T13:30:00Z', '2026-11-01T14:30:00Z'])
  })

  it('keeps all-day dates in the calendar even when the display time zone differs', () => {
    const allDay = {
      ...original, all_day: true, start_wall: '2026-03-08T00:00:00', end_wall: '2026-03-10T00:00:00',
      start_at: null, end_at: null, recurrence_rule: null,
    }
    const [item] = eventOccurrences([allDay], '2026-03-07', '2026-03-11', 'Pacific/Honolulu')
    expect([item.firstDay, item.endDay]).toEqual(['2026-03-08', '2026-03-10'])
    expect(eventOccurrences([allDay], '2026-03-10', '2026-03-11', 'Pacific/Honolulu')).toEqual([])
  })

  it('materializes an override at its new date and suppresses the original and canceled occurrences', () => {
    const series = {
      ...original,
      exceptions: [
        { original_start: '2026-03-08T09:30:00', override_event_id: 'override' },
        { original_start: '2026-03-15T09:30:00', override_event_id: null },
      ],
      recurrence_stop: '2026-03-22T09:30:00',
    }
    const replacement = {
      ...original, id: 'override', start_wall: '2026-03-11T09:30:00', end_wall: '2026-03-11T10:30:00', recurrence_rule: null,
    }
    const items = eventOccurrences([series, replacement], '2026-03-07', '2026-04-01', timeZone)
    expect(items.map(({ originalStart, firstDay, seriesId }) => [originalStart, firstDay, seriesId]))
      .toEqual([['2026-03-08T09:30:00', '2026-03-11', 'series']])
  })

  it('skips months that do not contain the selected date', () => {
    const series = {
      ...original, start_wall: '2026-01-31T09:30:00', end_wall: '2026-01-31T10:30:00', recurrence_rule: 'FREQ=MONTHLY',
    }
    expect(eventOccurrences([series], '2026-02-01', '2026-04-01', timeZone).map(({ firstDay }) => firstDay))
      .toEqual(['2026-03-31'])
  })
})

describe('occurrence phase', () => {
  const [church] = eventOccurrences([{ ...original, recurrence_rule: null }], '2026-03-01', '2026-03-02', timeZone)
  const at = (wall: string) => Temporal.PlainDateTime.from(wall).toZonedDateTime(timeZone).toInstant()

  it('is ahead before the start, now during, and ended at the end time', () => {
    expect(occurrencePhase(church, at('2026-03-01T09:29'))).toBe('ahead')
    expect(occurrencePhase(church, at('2026-03-01T09:30'))).toBe('now')
    expect(occurrencePhase(church, at('2026-03-01T10:29'))).toBe('now')
    expect(occurrencePhase(church, at('2026-03-01T10:30'))).toBe('ended')
  })

  it('keeps all-day events all day', () => {
    const allDay = { ...church, event: { ...church.event, all_day: true } }
    expect(occurrencePhase(allDay, at('2026-03-01T23:00'))).toBe('all-day')
  })
})
