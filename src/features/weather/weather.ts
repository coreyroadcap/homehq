import { useQuery } from '@tanstack/react-query'
import { apiGet, apiRpc } from '@/lib/api'
import type { DailyWeather, Forecast, HourlyWeather, Place, WeatherResponse } from '@shared/weather'

export type { DailyWeather, Forecast, HourlyWeather, Place, WeatherResponse } from '@shared/weather'
export { compassDirection, describeWeather } from '@shared/weather'

export const weatherKey = (id: string) => ['weather', id] as const

export function useWeather(householdId: string) {
  return useQuery({
    queryKey: weatherKey(householdId),
    queryFn: () => apiGet<WeatherResponse>(`households/${encodeURIComponent(householdId)}/weather`),
    // The Worker refreshes from the provider at most every 30 minutes; checking every 10 is plenty.
    refetchInterval: 10 * 60_000,
    staleTime: 5 * 60_000,
  })
}

export function searchPlaces(query: string) {
  return apiGet<Place[]>(`places?q=${encodeURIComponent(query)}`)
}

export function saveLocation(householdId: string, place: Place | null) {
  return apiRpc('save_household_location', {
    p_household_id: householdId,
    p_name: place?.name ?? null,
    p_latitude: place?.latitude ?? null,
    p_longitude: place?.longitude ?? null,
  })
}

/** Hours from the current local hour onward. `localNow` is a household wall time such as '2026-12-12T14:35'. */
export function upcomingHours(forecast: Forecast, localNow: string, count: number): HourlyWeather[] {
  const hour = localNow.slice(0, 13)
  return forecast.hourly.filter(({ time }) => time.slice(0, 13) >= hour).slice(0, count)
}

export interface WeatherBlock {
  label: string
  /** e.g. '6 AM – 12 PM'; the first block starts at the current hour. */
  range: string
  low: number
  high: number
  feels_low: number
  feels_high: number
  precip_chance: number
  code: number
  is_day: boolean
}

const blockNames = ['Overnight', 'Morning', 'Afternoon', 'Evening']

/**
 * The next 24 hours as four 6-hour blocks aligned to the clock (12–6 AM overnight, 6 AM–12 PM morning, and so on),
 * starting with the block that holds the current hour. When that block has less than two hours left, it starts with
 * the next one instead, since the current conditions are already shown. For deciding what to wear.
 */
export function sixHourBlocks(forecast: Forecast, localNow: string): WeatherBlock[] {
  const today = localNow.slice(0, 10)
  const currentHour = localNow.slice(0, 13)
  const firstIndex = forecast.hourly.findIndex(({ time }) => time.slice(0, 13) >= currentHour)
  if (firstIndex < 0) return []
  const blocks: WeatherBlock[] = []
  const sizes: number[] = []
  let index = firstIndex
  while (blocks.length < 5 && index < forecast.hourly.length) {
    const startHour = Number(forecast.hourly[index].time.slice(11, 13))
    const slot = Math.floor(startHour / 6)
    const hours: HourlyWeather[] = []
    while (index < forecast.hourly.length && Math.floor(Number(forecast.hourly[index].time.slice(11, 13)) / 6) === slot) {
      hours.push(forecast.hourly[index])
      index += 1
    }
    const first = hours[0]
    const date = first.time.slice(0, 10)
    const endHour = ((slot + 1) * 6) % 24
    const temperatures = hours.map(({ temperature }) => temperature)
    const feels = hours.map(({ temperature, feels_like }) => feels_like ?? temperature)
    const middle = hours[Math.floor(hours.length / 2)]
    blocks.push({
      label: date === today || slot === 0 ? blockNames[slot] : `Tomorrow ${blockNames[slot].toLowerCase()}`,
      range: `${clockLabel(first.time)} – ${clockLabel(`${date}T${String(endHour).padStart(2, '0')}:00`)}`,
      low: Math.min(...temperatures),
      high: Math.max(...temperatures),
      feels_low: Math.min(...feels),
      feels_high: Math.max(...feels),
      precip_chance: Math.max(...hours.map(({ precip_chance }) => precip_chance)),
      // WMO codes rise with severity, so the highest code is the weather worth dressing for.
      code: Math.max(...hours.map(({ code }) => code)),
      is_day: isDaytime(forecast, middle.time),
    })
    sizes.push(hours.length)
  }
  const start = sizes[0] < 2 && blocks.length > 4 ? 1 : 0
  return blocks.slice(start, start + 4)
}

export interface DayPart {
  label: string
  temperature: number
  code: number
  precip_chance: number
}

const parts: [string, number, number, number][] = [
  // label, first hour, last hour, representative hour
  ['Morning', 6, 11, 9],
  ['Afternoon', 12, 17, 15],
  ['Evening', 18, 23, 20],
]

/** Morning, afternoon and evening summaries for one day, from the hourly forecast. */
export function dayParts(forecast: Forecast, date: string): DayPart[] {
  const hours = forecast.hourly.filter(({ time }) => time.startsWith(date))
  return parts.flatMap(([label, first, last, middle]) => {
    const window = hours.filter(({ time }) => {
      const hour = Number(time.slice(11, 13))
      return hour >= first && hour <= last
    })
    const representative = window.find(({ time }) => Number(time.slice(11, 13)) === middle) ?? window[0]
    if (!representative) return []
    return [{
      label,
      temperature: representative.temperature,
      code: representative.code,
      precip_chance: Math.max(...window.map(({ precip_chance }) => precip_chance)),
    }]
  })
}

export function today(forecast: Forecast, date: string): DailyWeather | undefined {
  return forecast.days.find((day) => day.date === date)
}

/** '2026-12-12T15:00' → '3 PM'; with minutes → '7:14 AM'. */
export function clockLabel(wallTime: string, withMinutes = false) {
  const hour = Number(wallTime.slice(11, 13))
  const minutes = wallTime.slice(14, 16)
  const suffix = hour < 12 ? 'AM' : 'PM'
  return `${hour % 12 || 12}${withMinutes ? `:${minutes}` : ''} ${suffix}`
}

export function isDaytime(forecast: Forecast, wallTime: string) {
  const day = forecast.days.find(({ date }) => wallTime.startsWith(date))
  return day?.sunrise && day.sunset ? wallTime >= day.sunrise && wallTime < day.sunset : true
}

export function precipitationText(day: DailyWeather) {
  if (day.snow_amount >= 0.1) return `${day.snow_amount.toFixed(1)} in snow`
  if (day.precip_amount >= 0.01) return `${day.precip_amount.toFixed(2)} in`
  return 'None expected'
}
