import { describe, expect, it } from 'vitest'
import type { Forecast } from '@shared/weather'
import { clockLabel, dayParts, isDaytime, precipitationText, sixHourBlocks, upcomingHours } from './weather'

const hours = Array.from({ length: 48 }, (_, i) => `2026-12-${12 + Math.floor(i / 24)}T${String(i % 24).padStart(2, '0')}:00`)
const day = {
  code: 3, high: 50, low: 30, feels_high: 48, feels_low: 25, precip_chance: 40, precip_amount: 0, snow_amount: 0,
  wind_max: 10, gust_max: 20, wind_direction: 0, uv_max: 2,
}
const forecast: Forecast = {
  location_name: 'Home', fetched_at: '2026-12-12T19:00:00Z', stale: false,
  current: { time: '2026-12-12T14:30', temperature: 40, feels_like: 35, code: 3, is_day: true, humidity: 60, wind_speed: 5, wind_gusts: 10, wind_direction: 90 },
  hourly: hours.map((time, i) => ({ time, temperature: i, precip_chance: i % 24 === 13 ? 70 : 5, code: 3, wind_speed: 5 })),
  days: [
    { ...day, date: '2026-12-12', sunrise: '2026-12-12T07:16', sunset: '2026-12-12T16:52' },
    { ...day, date: '2026-12-13', sunrise: '2026-12-13T07:17', sunset: '2026-12-13T16:52' },
  ],
}

describe('weather display helpers', () => {
  it('starts the hourly strip at the current hour', () => {
    const next = upcomingHours(forecast, '2026-12-12T14:35', 12)
    expect(next[0].time).toBe('2026-12-12T14:00')
    expect(next).toHaveLength(12)
    expect(next.at(-1)?.time).toBe('2026-12-13T01:00')
  })

  it('summarizes morning, afternoon and evening with the highest rain chance in each', () => {
    expect(dayParts(forecast, '2026-12-13')).toEqual([
      { label: 'Morning', temperature: 33, code: 3, precip_chance: 5 },
      { label: 'Afternoon', temperature: 39, code: 3, precip_chance: 70 },
      { label: 'Evening', temperature: 44, code: 3, precip_chance: 5 },
    ])
  })

  it('splits the next 24 hours into clock-aligned 6-hour blocks starting now', () => {
    const blocks = sixHourBlocks(forecast, '2026-12-12T14:35')
    expect(blocks.map(({ label, range }) => [label, range])).toEqual([
      ['Afternoon', '2 PM – 6 PM'],
      ['Evening', '6 PM – 12 AM'],
      ['Overnight', '12 AM – 6 AM'],
      ['Tomorrow morning', '6 AM – 12 PM'],
    ])
    // Temperatures equal the hour index in the fixture; feels-like falls back to temperature when missing.
    expect(blocks[0]).toMatchObject({ low: 14, high: 17, feels_low: 14, feels_high: 17, precip_chance: 5, is_day: true })
    expect(blocks[3]).toMatchObject({ low: 30, high: 35, precip_chance: 5 })
    expect(sixHourBlocks(forecast, '2026-12-12T01:10').map(({ label }) => label))
      .toEqual(['Overnight', 'Morning', 'Afternoon', 'Evening'])
    // Late at night the last few minutes of the evening are skipped in favor of tomorrow.
    expect(sixHourBlocks(forecast, '2026-12-12T23:35').map(({ label }) => label))
      .toEqual(['Overnight', 'Tomorrow morning', 'Tomorrow afternoon', 'Tomorrow evening'])
  })

  it('uses feels-like temperatures and the highest rain chance in each block', () => {
    const withFeels = { ...forecast, hourly: forecast.hourly.map((hour) => ({ ...hour, feels_like: hour.temperature - 6 })) }
    const block = sixHourBlocks(withFeels, '2026-12-13T12:00')[0]
    expect(block).toMatchObject({ label: 'Afternoon', feels_low: 30, feels_high: 35, precip_chance: 70 })
  })

  it('formats clock times and daylight', () => {
    expect(clockLabel('2026-12-12T00:00')).toBe('12 AM')
    expect(clockLabel('2026-12-12T15:00')).toBe('3 PM')
    expect(clockLabel('2026-12-12T07:16', true)).toBe('7:16 AM')
    expect(isDaytime(forecast, '2026-12-12T12:00')).toBe(true)
    expect(isDaytime(forecast, '2026-12-12T18:00')).toBe(false)
  })

  it('describes precipitation amounts', () => {
    expect(precipitationText({ ...forecast.days[0] })).toBe('None expected')
    expect(precipitationText({ ...forecast.days[0], precip_amount: 0.25 })).toBe('0.25 in')
    expect(precipitationText({ ...forecast.days[0], precip_amount: 0.25, snow_amount: 2 })).toBe('2.0 in snow')
  })
})
