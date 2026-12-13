import { describe, expect, it } from 'vitest'
import { clockTime, formatDateTime, formatTime } from './time-format'

describe('24-hour time', () => {
  const instant = Date.UTC(2026, 11, 13, 20, 5, 9)
  it('formats instants without AM/PM', () => {
    expect(formatTime(instant, 'America/New_York')).toBe('15:05')
    expect(formatTime(instant, 'America/New_York', { seconds: true })).toBe('15:05:09')
    expect(formatTime(Date.UTC(2026, 11, 13, 5, 0), 'America/New_York')).toBe('00:00')
    expect(formatDateTime(instant, 'America/New_York')).toMatch(/15:05$/)
  })
  it('formats wall-clock strings', () => {
    expect(clockTime('2026-12-12T07:14')).toBe('07:14')
    expect(clockTime('18:30:00')).toBe('18:30')
  })
})
