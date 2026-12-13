import { describe, expect, it } from 'vitest'
import { federalHolidays, holidayLabel, holidaysBetween } from './holidays'

describe('federal holidays', () => {
  it('lists the eleven 2026 holidays with observed days', () => {
    expect(federalHolidays(2026).map((holiday) => `${holiday.date} ${holidayLabel(holiday)}`)).toEqual([
      "2026-01-01 New Year's Day",
      '2026-01-19 Martin Luther King Jr. Day',
      "2026-02-16 Presidents' Day",
      '2026-05-25 Memorial Day',
      '2026-06-19 Juneteenth',
      '2026-07-03 Independence Day (observed)',
      '2026-07-04 Independence Day',
      '2026-09-07 Labor Day',
      '2026-10-12 Columbus Day',
      '2026-11-11 Veterans Day',
      '2026-11-26 Thanksgiving',
      '2026-12-25 Christmas Day',
    ])
  })

  it('moves Sunday holidays to Monday and Saturday New Year to Dec 31 of the year before', () => {
    const in2027 = federalHolidays(2027).map(({ date, observed }) => `${date}${observed ? '*' : ''}`)
    expect(in2027).toContain('2027-06-18*') // Juneteenth Saturday
    expect(in2027).toContain('2027-12-24*') // Christmas Saturday
    expect(in2027).toContain('2027-12-31*') // New Year's Day 2028 is a Saturday
    expect(federalHolidays(2028).some(({ date }) => date === '2027-12-31')).toBe(false)
    expect(federalHolidays(2028).find(({ date }) => date === '2028-01-01')?.observed).toBe(false)
    expect(federalHolidays(2028).map(({ date }) => date)).toContain('2028-12-25')
    expect(federalHolidays(2033).filter(({ observed }) => observed).map(({ date }) => date)).toContain('2033-12-26')
  })

  it('finds the last Monday in May and the fourth Thursday in November', () => {
    expect(federalHolidays(2030).find(({ name }) => name === 'Memorial Day')?.date).toBe('2030-05-27')
    expect(federalHolidays(2029).find(({ name }) => name === 'Thanksgiving')?.date).toBe('2029-11-22')
  })

  it('selects a window that crosses a year', () => {
    expect(holidaysBetween('2027-12-20', '2028-01-20').map(({ date }) => date))
      .toEqual(['2027-12-24', '2027-12-25', '2027-12-31', '2028-01-01', '2028-01-17'])
  })
})
