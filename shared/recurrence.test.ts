import { describe, expect, it } from 'vitest'
import {
  buildRule, monthlyModes, normalizeRule, parseRule, repeatSummary, ruleOccursAt, stopFromUntil, untilFromStop,
} from './recurrence'

describe('repeat rules', () => {
  it('keeps the original plain rules as they were', () => {
    for (const rule of ['FREQ=DAILY', 'FREQ=WEEKLY', 'FREQ=MONTHLY', 'FREQ=YEARLY']) expect(normalizeRule(rule)).toBe(rule)
    expect(buildRule({ frequency: 'WEEKLY', interval: 1, days: [6], monthly: 'day' }, '2026-12-12')).toBe('FREQ=WEEKLY')
  })

  it('writes every other Saturday for recycling', () => {
    const rule = buildRule({ frequency: 'WEEKLY', interval: 2, days: [6], monthly: 'day' }, '2026-12-12')
    expect(rule).toBe('FREQ=WEEKLY;INTERVAL=2;WKST=SU')
    expect(ruleOccursAt(rule, '2026-12-12T07:00:00', '2026-12-26T07:00:00')).toBe(true)
    expect(ruleOccursAt(rule, '2026-12-12T07:00:00', '2026-12-19T07:00:00')).toBe(false)
    expect(repeatSummary(parseRule(rule, '2026-12-12'), '2026-12-12', '2027-06-12'))
      .toBe('Repeats every 2 weeks on Sat until Jun 12, 2027')
  })

  it('supports several weekdays and the nth or last weekday of the month', () => {
    const weekdays = buildRule({ frequency: 'WEEKLY', interval: 1, days: [5, 1, 3], monthly: 'day' }, '2026-12-14')
    expect(weekdays).toBe('FREQ=WEEKLY;BYDAY=MO,WE,FR')
    expect(parseRule(weekdays, '2026-12-14')?.days).toEqual([1, 3, 5])
    expect(buildRule({ frequency: 'MONTHLY', interval: 1, days: [], monthly: 'nth' }, '2026-12-08')).toBe('FREQ=MONTHLY;BYDAY=2TU')
    expect(monthlyModes('2026-12-25')).toEqual(['day', 'nth', 'last'])
    expect(monthlyModes('2026-12-29')).toEqual(['day', 'last'])
    const last = buildRule({ frequency: 'MONTHLY', interval: 1, days: [], monthly: 'last' }, '2026-12-29')
    expect(last).toBe('FREQ=MONTHLY;BYDAY=-1TU')
    expect(ruleOccursAt(last, '2026-12-29T18:00', '2027-01-26T18:00')).toBe(true)
    expect(repeatSummary(parseRule(last, '2026-12-29'), '2026-12-29', null)).toBe('Repeats monthly on the last Tuesday')
  })

  it('rejects rules outside the supported set', () => {
    for (const rule of ['FREQ=HOURLY', 'FREQ=DAILY;COUNT=3', 'FREQ=WEEKLY;INTERVAL=0', 'FREQ=WEEKLY;BYDAY=XX', 'FREQ=YEARLY;BYDAY=MO']) {
      expect(() => normalizeRule(rule)).toThrow()
    }
  })

  it('round-trips an inclusive until date through the stored stop', () => {
    expect(stopFromUntil('2027-06-12')).toBe('2027-06-13T00:00:00')
    expect(untilFromStop('2027-06-13T00:00:00', '2026-12-12T07:00:00')).toBe('2027-06-12')
    // A stop left by a "this and future" split sits on the first moved occurrence.
    expect(untilFromStop('2027-01-09T07:00:00', '2026-12-12T07:00:00')).toBe('2027-01-08')
  })
})
