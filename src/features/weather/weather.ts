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
