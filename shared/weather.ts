// Forecast shapes shared by the Worker and the browser app. Values are already in US units
// (°F, mph, inches). Times are household-local wall times, 'YYYY-MM-DDTHH:MM'.

export interface Place {
  name: string
  latitude: number
  longitude: number
}

export interface CurrentWeather {
  time: string
  temperature: number
  feels_like: number
  code: number
  is_day: boolean
  humidity: number
  wind_speed: number
  wind_gusts: number
  wind_direction: number
}

export interface HourlyWeather {
  time: string
  temperature: number
  /** Missing from forecasts saved before it was added; use temperature then. */
  feels_like?: number
  precip_chance: number
  code: number
  wind_speed: number
}

export interface DailyWeather {
  date: string
  code: number
  high: number
  low: number
  feels_high: number
  feels_low: number
  precip_chance: number
  precip_amount: number
  snow_amount: number
  wind_max: number
  gust_max: number
  wind_direction: number
  uv_max: number
  sunrise: string
  sunset: string
}

export interface Forecast {
  location_name: string
  fetched_at: string
  /** True when the provider could not be reached and an older saved forecast is shown. */
  stale: boolean
  current: CurrentWeather
  hourly: HourlyWeather[]
  days: DailyWeather[]
}

export type WeatherResponse = { status: 'no_location' } | { status: 'ok'; forecast: Forecast }

const conditions: [number[], string, string, string][] = [
  // codes, label, day icon, night icon (WMO weather interpretation codes)
  [[0], 'Clear', '☀️', '🌙'],
  [[1], 'Mostly clear', '🌤️', '🌙'],
  [[2], 'Partly cloudy', '⛅', '☁️'],
  [[3], 'Cloudy', '☁️', '☁️'],
  [[45, 48], 'Fog', '🌫️', '🌫️'],
  [[51, 53, 55], 'Drizzle', '🌦️', '🌧️'],
  [[56, 57], 'Freezing drizzle', '🌧️', '🌧️'],
  [[61, 63], 'Rain', '🌧️', '🌧️'],
  [[65], 'Heavy rain', '🌧️', '🌧️'],
  [[66, 67], 'Freezing rain', '🌧️', '🌧️'],
  [[71, 73, 77], 'Snow', '🌨️', '🌨️'],
  [[75], 'Heavy snow', '❄️', '❄️'],
  [[80, 81], 'Showers', '🌦️', '🌧️'],
  [[82], 'Heavy showers', '🌧️', '🌧️'],
  [[85, 86], 'Snow showers', '🌨️', '🌨️'],
  [[95], 'Thunderstorms', '⛈️', '⛈️'],
  [[96, 99], 'Thunderstorms with hail', '⛈️', '⛈️'],
]

export function describeWeather(code: number, isDay = true) {
  const match = conditions.find(([codes]) => codes.includes(code))
  return match ? { label: match[1], icon: isDay ? match[2] : match[3] } : { label: 'Unknown', icon: '🌡️' }
}

export function compassDirection(degrees: number) {
  const points = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
  return points[Math.round((((degrees % 360) + 360) % 360) / 45) % 8]
}
