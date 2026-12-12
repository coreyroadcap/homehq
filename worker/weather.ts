// Live forecast from Open-Meteo (free, no API key). The Worker asks for at most one forecast per
// household every 30 minutes and keeps the last one in D1, so phones and displays share it.
import type { Forecast, Place, WeatherResponse } from '../shared/weather'
import { UserError, type Db, type Value } from './store'

export const cacheMinutes = 30
const forecastUrl = 'https://api.open-meteo.com/v1/forecast'
const geocodeUrl = 'https://geocoding-api.open-meteo.com/v1/search'

type Fetch = (url: string) => Promise<Response>

interface LocatedHousehold {
  id: string
  time_zone: string
  location_name: string | null
  latitude: number | null
  longitude: number | null
}

export function forecastRequestUrl(latitude: number, longitude: number, timeZone: string) {
  const params = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
    timezone: timeZone,
    forecast_days: '8',
    temperature_unit: 'fahrenheit',
    wind_speed_unit: 'mph',
    precipitation_unit: 'inch',
    current: 'temperature_2m,apparent_temperature,weather_code,is_day,relative_humidity_2m,wind_speed_10m,wind_gusts_10m,wind_direction_10m',
    hourly: 'temperature_2m,apparent_temperature,precipitation_probability,weather_code,wind_speed_10m',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,apparent_temperature_max,apparent_temperature_min,precipitation_probability_max,precipitation_sum,snowfall_sum,wind_speed_10m_max,wind_gusts_10m_max,wind_direction_10m_dominant,uv_index_max,sunrise,sunset',
  })
  return `${forecastUrl}?${params}`
}

type Series = Record<string, (number | string | null)[] | undefined>
const round = (value: unknown) => (typeof value === 'number' ? Math.round(value) : 0)
const decimal = (value: unknown) => (typeof value === 'number' ? Math.round(value * 100) / 100 : 0)
const at = (series: Series, key: string, index: number) => series[key]?.[index] ?? null

/** Turns Open-Meteo's column-oriented response into the rows the app displays. */
export function normalizeForecast(body: unknown, locationName: string, fetchedAt: string): Forecast {
  const data = body as { current?: Record<string, unknown>; hourly?: Series; daily?: Series }
  const current = data.current
  const hourly = data.hourly
  const daily = data.daily
  if (!current || !hourly?.time || !daily?.time) throw new Error('Unexpected forecast response.')
  return {
    location_name: locationName,
    fetched_at: fetchedAt,
    stale: false,
    current: {
      time: String(current.time),
      temperature: round(current.temperature_2m),
      feels_like: round(current.apparent_temperature),
      code: round(current.weather_code),
      is_day: current.is_day === 1,
      humidity: round(current.relative_humidity_2m),
      wind_speed: round(current.wind_speed_10m),
      wind_gusts: round(current.wind_gusts_10m),
      wind_direction: round(current.wind_direction_10m),
    },
    hourly: hourly.time.map((time, i) => ({
      time: String(time),
      temperature: round(at(hourly, 'temperature_2m', i)),
      feels_like: round(at(hourly, 'apparent_temperature', i) ?? at(hourly, 'temperature_2m', i)),
      precip_chance: round(at(hourly, 'precipitation_probability', i)),
      code: round(at(hourly, 'weather_code', i)),
      wind_speed: round(at(hourly, 'wind_speed_10m', i)),
    })),
    days: daily.time.map((date, i) => ({
      date: String(date),
      code: round(at(daily, 'weather_code', i)),
      high: round(at(daily, 'temperature_2m_max', i)),
      low: round(at(daily, 'temperature_2m_min', i)),
      feels_high: round(at(daily, 'apparent_temperature_max', i)),
      feels_low: round(at(daily, 'apparent_temperature_min', i)),
      precip_chance: round(at(daily, 'precipitation_probability_max', i)),
      precip_amount: decimal(at(daily, 'precipitation_sum', i)),
      snow_amount: decimal(at(daily, 'snowfall_sum', i)),
      wind_max: round(at(daily, 'wind_speed_10m_max', i)),
      gust_max: round(at(daily, 'wind_gusts_10m_max', i)),
      wind_direction: round(at(daily, 'wind_direction_10m_dominant', i)),
      uv_max: Math.round(Number(at(daily, 'uv_index_max', i) ?? 0)),
      sunrise: String(at(daily, 'sunrise', i) ?? ''),
      sunset: String(at(daily, 'sunset', i) ?? ''),
    })),
  }
}

interface CacheRow { latitude: number; longitude: number; time_zone: string; fetched_at: string; payload: string }

export async function getWeather(db: Db, householdId: string, fetcher: Fetch, now = new Date()): Promise<WeatherResponse> {
  const [household] = await db.all<LocatedHousehold>(
    'select id, time_zone, location_name, latitude, longitude from households where id = ?', householdId)
  if (!household) throw new UserError('Household could not be found.')
  if (household.latitude === null || household.longitude === null) return { status: 'no_location' }

  const [cached] = await db.all<CacheRow>(
    'select latitude, longitude, time_zone, fetched_at, payload from weather_cache where household_id = ?', householdId)
  const matches = cached && cached.latitude === household.latitude && cached.longitude === household.longitude
    && cached.time_zone === household.time_zone
  if (matches && now.getTime() - Date.parse(cached.fetched_at) < cacheMinutes * 60_000) {
    return { status: 'ok', forecast: JSON.parse(cached.payload) as Forecast }
  }

  try {
    const response = await fetcher(forecastRequestUrl(household.latitude, household.longitude, household.time_zone))
    if (!response.ok) throw new Error(`Forecast request failed with ${response.status}.`)
    const fetchedAt = now.toISOString()
    const forecast = normalizeForecast(await response.json(), household.location_name ?? 'Home', fetchedAt)
    const params: Value[] = [householdId, household.latitude, household.longitude, household.time_zone, fetchedAt,
      JSON.stringify(forecast)]
    await db.batch([{
      sql: `insert into weather_cache (household_id, latitude, longitude, time_zone, fetched_at, payload)
            values (?, ?, ?, ?, ?, ?)
            on conflict (household_id) do update set latitude = excluded.latitude, longitude = excluded.longitude,
              time_zone = excluded.time_zone, fetched_at = excluded.fetched_at, payload = excluded.payload`,
      params,
    }])
    return { status: 'ok', forecast }
  } catch (error) {
    console.error(error)
    if (matches) return { status: 'ok', forecast: { ...JSON.parse(cached.payload) as Forecast, stale: true } }
    throw new UserError('The forecast could not be loaded right now. Try again in a few minutes.')
  }
}

/** Looks up towns and postal codes for the home location setting. */
export async function searchPlaces(query: string, fetcher: Fetch): Promise<Place[]> {
  const name = query.trim()
  if (name.length < 2) return []
  const params = new URLSearchParams({ name: name.slice(0, 100), count: '8', language: 'en', format: 'json' })
  const response = await fetcher(`${geocodeUrl}?${params}`)
  if (!response.ok) throw new UserError('Place search is unavailable right now. Try again in a few minutes.')
  const body = await response.json() as { results?: Record<string, unknown>[] }
  return (body.results ?? []).map((result) => ({
    name: [result.name, result.admin1, result.country_code === 'US' ? null : result.country]
      .filter((part) => typeof part === 'string' && part).join(', '),
    latitude: Number(result.latitude),
    longitude: Number(result.longitude),
  })).filter(({ latitude, longitude }) => Number.isFinite(latitude) && Number.isFinite(longitude))
}

export async function saveHouseholdLocation(db: Db, householdId: string, place: Place | null) {
  const [household] = await db.all<{ id: string }>('select id from households where id = ?', householdId)
  if (!household) throw new UserError('Household could not be found.')
  if (place) {
    const name = place.name.trim()
    if (!name || name.length > 120) throw new UserError('Enter a location name.')
    if (!(Math.abs(place.latitude) <= 90) || !(Math.abs(place.longitude) <= 180)) {
      throw new UserError('Choose a valid location.')
    }
  }
  // Round to about 1 km: plenty for a forecast, and it keeps the exact address out of storage.
  const coordinate = (value: number) => Math.round(value * 100) / 100
  await db.batch([
    {
      sql: 'update households set location_name = ?, latitude = ?, longitude = ? where id = ?',
      params: [place?.name.trim() ?? null, place ? coordinate(place.latitude) : null,
        place ? coordinate(place.longitude) : null, householdId],
    },
    { sql: 'delete from weather_cache where household_id = ?', params: [householdId] },
  ])
}
