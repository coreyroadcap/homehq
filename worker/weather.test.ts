// Forecast caching and normalization against the real migrations on in-memory SQLite, with a fake provider.
import { readdirSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { beforeEach, describe, expect, it } from 'vitest'
import { initializeHousehold, type Db, type Value } from './store'
import { forecastRequestUrl, getWeather, normalizeForecast, saveHouseholdLocation, searchPlaces } from './weather'

const migrations = new URL('../migrations/', import.meta.url)

function sqliteDb(): Db {
  const raw = new DatabaseSync(':memory:')
  raw.exec('pragma foreign_keys = on')
  for (const file of readdirSync(migrations).filter((name) => name.endsWith('.sql')).sort()) {
    raw.exec(readFileSync(new URL(file, migrations), 'utf8'))
  }
  return {
    async all<T>(sql: string, ...params: Value[]) {
      return raw.prepare(sql).all(...params) as T[]
    },
    async batch(statements) {
      raw.exec('begin')
      try {
        for (const { sql, params } of statements) raw.prepare(sql).run(...params)
        raw.exec('commit')
      } catch (error) {
        raw.exec('rollback')
        throw error
      }
    },
  }
}

// A trimmed Open-Meteo response with synthetic values.
const hours = Array.from({ length: 48 }, (_, i) => `2026-12-${12 + Math.floor(i / 24)}T${String(i % 24).padStart(2, '0')}:00`)
const sample = {
  current: {
    time: '2026-12-12T14:30', temperature_2m: 41.6, apparent_temperature: 36.2, weather_code: 3, is_day: 1,
    relative_humidity_2m: 71, wind_speed_10m: 9.4, wind_gusts_10m: 21.7, wind_direction_10m: 310,
  },
  hourly: {
    time: hours,
    temperature_2m: hours.map((_, i) => 30 + (i % 24)),
    apparent_temperature: hours.map((_, i) => 25 + (i % 24)),
    precipitation_probability: hours.map((_, i) => (i % 24 >= 12 && i % 24 <= 17 ? 60 : 10)),
    weather_code: hours.map(() => 61),
    wind_speed_10m: hours.map(() => 8),
  },
  daily: {
    time: ['2026-12-12', '2026-12-13'],
    weather_code: [61, 71],
    temperature_2m_max: [45.4, 33.1],
    temperature_2m_min: [31.2, 22.8],
    apparent_temperature_max: [40, 27],
    apparent_temperature_min: [25, 15],
    precipitation_probability_max: [80, 55],
    precipitation_sum: [0.374, 0.1],
    snowfall_sum: [0, 1.25],
    wind_speed_10m_max: [14.2, 20],
    wind_gusts_10m_max: [28.9, 35],
    wind_direction_10m_dominant: [300, 0],
    uv_index_max: [1.6, null],
    sunrise: ['2026-12-12T07:16', '2026-12-13T07:17'],
    sunset: ['2026-12-12T16:52', '2026-12-13T16:52'],
  },
}

const home = { name: 'Testville, Virginia', latitude: 38.123456, longitude: -78.987654 }

describe('weather', () => {
  let db: Db
  let householdId: string
  let calls: string[]
  let fail: boolean
  const fetcher = async (url: string) => {
    calls.push(url)
    if (fail) return new Response('down', { status: 503 })
    return Response.json(sample)
  }

  beforeEach(async () => {
    db = sqliteDb()
    householdId = await initializeHousehold(db, 'Test home', 'America/New_York', '#14654c')
    calls = []
    fail = false
  })

  it('normalizes the provider response into rounded US-unit rows', () => {
    const forecast = normalizeForecast(sample, 'Home', '2026-12-12T19:30:00.000Z')
    expect(forecast.current).toMatchObject({ temperature: 42, feels_like: 36, is_day: true, wind_gusts: 22 })
    expect(forecast.hourly).toHaveLength(48)
    expect(forecast.hourly[0]).toMatchObject({ temperature: 30, feels_like: 25 })
    expect(forecast.days[0]).toMatchObject({ high: 45, low: 31, precip_chance: 80, precip_amount: 0.37, uv_max: 2 })
    expect(forecast.days[1]).toMatchObject({ snow_amount: 1.25, uv_max: 0 })
    expect(() => normalizeForecast({}, 'Home', '')).toThrow()
  })

  it('asks for Fahrenheit, mph and inches in the household time zone', () => {
    const url = new URL(forecastRequestUrl(38.12, -78.99, 'America/New_York'))
    expect(url.searchParams.get('temperature_unit')).toBe('fahrenheit')
    expect(url.searchParams.get('wind_speed_unit')).toBe('mph')
    expect(url.searchParams.get('precipitation_unit')).toBe('inch')
    expect(url.searchParams.get('timezone')).toBe('America/New_York')
  })

  it('reports a missing location without calling the provider', async () => {
    expect(await getWeather(db, householdId, fetcher)).toEqual({ status: 'no_location' })
    expect(calls).toHaveLength(0)
  })

  it('stores rounded coordinates and reuses a forecast for 30 minutes', async () => {
    await saveHouseholdLocation(db, householdId, home)
    const [row] = await db.all<{ latitude: number; longitude: number }>('select latitude, longitude from households')
    expect(row).toEqual({ latitude: 38.12, longitude: -78.99 })

    const start = new Date('2026-12-12T19:00:00Z')
    const first = await getWeather(db, householdId, fetcher, start)
    expect(first.status).toBe('ok')
    if (first.status === 'ok') expect(first.forecast.location_name).toBe(home.name)
    await getWeather(db, householdId, fetcher, new Date('2026-12-12T19:29:00Z'))
    expect(calls).toHaveLength(1)
    await getWeather(db, householdId, fetcher, new Date('2026-12-12T19:31:00Z'))
    expect(calls).toHaveLength(2)
  })

  it('falls back to the saved forecast, marked stale, when the provider is down', async () => {
    await saveHouseholdLocation(db, householdId, home)
    await getWeather(db, householdId, fetcher, new Date('2026-12-12T19:00:00Z'))
    fail = true
    const later = await getWeather(db, householdId, fetcher, new Date('2026-12-12T21:00:00Z'))
    expect(later.status === 'ok' && later.forecast.stale).toBe(true)
  })

  it('fails with a readable message when nothing is saved and the provider is down', async () => {
    await saveHouseholdLocation(db, householdId, home)
    fail = true
    await expect(getWeather(db, householdId, fetcher)).rejects.toThrow(/could not be loaded/)
  })

  it('drops the saved forecast when the location changes or is removed', async () => {
    await saveHouseholdLocation(db, householdId, home)
    await getWeather(db, householdId, fetcher)
    await saveHouseholdLocation(db, householdId, { ...home, latitude: 40, longitude: -75 })
    expect(await db.all('select * from weather_cache')).toHaveLength(0)
    await saveHouseholdLocation(db, householdId, null)
    expect(await getWeather(db, householdId, fetcher)).toEqual({ status: 'no_location' })
  })

  it('rejects impossible coordinates', async () => {
    await expect(saveHouseholdLocation(db, householdId, { ...home, latitude: 95 })).rejects.toThrow(/valid location/)
  })

  it('formats place search results', async () => {
    const places = await searchPlaces('Testville', async () => Response.json({ results: [
      { name: 'Testville', admin1: 'Virginia', country: 'United States', country_code: 'US', latitude: 38.1, longitude: -78.9 },
      { name: 'Testville', admin1: 'Ontario', country: 'Canada', country_code: 'CA', latitude: 44, longitude: -79 },
    ] }))
    expect(places.map(({ name }) => name)).toEqual(['Testville, Virginia', 'Testville, Ontario, Canada'])
    expect(await searchPlaces('a', fetcher)).toEqual([])
  })
})
