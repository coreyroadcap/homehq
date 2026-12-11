import { describe, expect, it } from 'vitest'
import { dateInTimeZone } from './local-date'

describe('dateInTimeZone', () => {
  it.each([
    ['2026-03-08T04:59:59Z', '2026-03-07'],
    ['2026-03-08T05:00:00Z', '2026-03-08'],
    ['2026-03-09T03:59:59Z', '2026-03-08'],
    ['2026-03-09T04:00:00Z', '2026-03-09'],
    ['2026-11-01T05:30:00Z', '2026-11-01'],
    ['2026-11-01T06:30:00Z', '2026-11-01'],
    ['2026-11-02T04:59:59Z', '2026-11-01'],
    ['2026-11-02T05:00:00Z', '2026-11-02'],
  ])('handles local date boundaries around DST at %s', (timestamp, expected) => {
    expect(dateInTimeZone(new Date(timestamp), 'America/New_York')).toBe(expected)
  })

  it('uses the requested zone instead of the machine zone', () => {
    const instant = new Date('2026-01-01T02:00:00Z')
    expect(dateInTimeZone(instant, 'America/New_York')).toBe('2025-12-31')
    expect(dateInTimeZone(instant, 'Asia/Tokyo')).toBe('2026-01-01')
  })

  it('rejects an unknown time zone', () => {
    expect(() => dateInTimeZone(new Date(), 'Invalid/Zone')).toThrow(RangeError)
  })
})
