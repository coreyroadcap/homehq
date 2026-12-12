import { useEffect } from 'react'
import { Link, useLocation } from 'react-router'
import { Button } from '@/components/ui/button'
import { ErrorMessage, Loading } from '@/components/ui/async-state'
import { dateLabel } from '@/features/calendar/calendar'
import {
  clockLabel, compassDirection, dayParts, describeWeather, isDaytime, precipitationText, sixHourBlocks, today, upcomingHours, useWeather,
  type DailyWeather, type Forecast,
} from './weather'

function Updated({ forecast, timeZone }: { forecast: Forecast; timeZone: string }) {
  const time = new Intl.DateTimeFormat(undefined, { timeStyle: 'short', timeZone }).format(new Date(forecast.fetched_at))
  return (
    <p className="text-xs text-muted-foreground">
      {forecast.location_name} · Updated {time}
      {forecast.stale && <span role="status"> · The forecast service is not responding, so this may be out of date.</span>}
    </p>
  )
}

/** Loads the forecast and handles the loading, error and no-location states. */
function WithForecast({ householdId, children }: { householdId: string; children: (forecast: Forecast) => React.ReactNode }) {
  const weather = useWeather(householdId)
  if (weather.isPending) return <Loading>Loading the forecast…</Loading>
  if (weather.error) return <ErrorMessage message={weather.error.message} retry={() => void weather.refetch()} />
  if (weather.data.status === 'no_location') return (
    <p className="text-sm text-muted-foreground">
      Set your home location to see the forecast. <Link className="underline" to="/settings">Open settings</Link>
    </p>
  )
  return children(weather.data.forecast)
}

function TodayNow({ forecast, date }: { forecast: Forecast; date: string }) {
  const { current } = forecast
  const condition = describeWeather(current.code, current.is_day)
  const day = today(forecast, date)
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex items-center gap-3">
        <span className="text-5xl" aria-hidden="true">{condition.icon}</span>
        <div>
          <p className="text-4xl font-semibold tabular-nums">{current.temperature}°</p>
          <p className="text-sm">{condition.label} · Feels like {current.feels_like}°</p>
        </div>
      </div>
      {day && <dl className="grid grid-cols-2 gap-x-5 gap-y-1 text-sm">
        <dt className="text-muted-foreground">High / low</dt><dd className="font-semibold tabular-nums">{day.high}° / {day.low}°</dd>
        <dt className="text-muted-foreground">Rain chance</dt><dd className="font-semibold tabular-nums">{day.precip_chance}%</dd>
        <dt className="text-muted-foreground">Wind</dt>
        <dd className="font-semibold tabular-nums">{current.wind_speed} mph {compassDirection(current.wind_direction)}
          {current.wind_gusts > current.wind_speed + 5 && <span className="font-normal">, gusts {current.wind_gusts}</span>}</dd>
      </dl>}
    </div>
  )
}

function HourlyStrip({ forecast, localNow, hours }: { forecast: Forecast; localNow: string; hours: number }) {
  return (
    <ul className="-mx-1 flex gap-1 overflow-x-auto pb-1" aria-label="Hourly forecast">
      {upcomingHours(forecast, localNow, hours).map((hour, index) => {
        const condition = describeWeather(hour.code, isDaytime(forecast, hour.time))
        return (
          <li key={hour.time} className="min-w-14 flex-1 space-y-0.5 rounded-md px-1 py-1.5 text-center">
            <p className="text-xs text-muted-foreground">{index === 0 ? 'Now' : clockLabel(hour.time)}</p>
            <p className="text-lg" aria-label={condition.label} title={condition.label}>{condition.icon}</p>
            <p className="font-semibold tabular-nums">{hour.temperature}°</p>
            <p className="text-xs tabular-nums text-muted-foreground">{hour.precip_chance}%</p>
          </li>
        )
      })}
    </ul>
  )
}

const range = (low: number, high: number) => (low === high ? `${low}°` : `${low}–${high}°`)

/** Four 6-hour blocks for the next day: what it will feel like outside, for deciding what everyone wears. */
function SixHourBlocks({ forecast, localNow }: { forecast: Forecast; localNow: string }) {
  return (
    <ul className="grid grid-cols-2 gap-2 lg:grid-cols-4" aria-label="Next 24 hours in 6-hour blocks">
      {sixHourBlocks(forecast, localNow).map((block) => {
        const condition = describeWeather(block.code, block.is_day)
        return (
          <li key={block.range} className="space-y-1 rounded-lg bg-muted p-3">
            <p className="font-semibold leading-tight">{block.label}</p>
            <p className="text-xs text-muted-foreground">{block.range}</p>
            <p className="flex items-center gap-2 pt-1">
              <span className="text-2xl" aria-hidden="true">{condition.icon}</span>
              <span className="text-xl font-semibold tabular-nums">{range(block.low, block.high)}</span>
            </p>
            <p className="text-sm">{condition.label}</p>
            <p className="text-sm tabular-nums">Feels like {range(block.feels_low, block.feels_high)}</p>
            <p className="text-sm tabular-nums">{block.precip_chance}% rain</p>
          </li>
        )
      })}
    </ul>
  )
}

/** Dashboard card: today's forecast first, then a quick look at the next few days. */
export function WeatherToday({ householdId, timeZone, localNow }: { householdId: string; timeZone: string; localNow: string }) {
  const date = localNow.slice(0, 10)
  return (
    <section className="panel space-y-4" aria-labelledby="weather-today">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="weather-today" className="text-lg font-semibold">Today’s weather</h2>
        <Button asChild><Link to="/weather">Full forecast</Link></Button>
      </div>
      <WithForecast householdId={householdId}>{(forecast) => <>
        <TodayNow forecast={forecast} date={date} />
        <SixHourBlocks forecast={forecast} localNow={localNow} />
        <ul className="grid grid-cols-3 gap-2 border-t border-border pt-3 text-sm" aria-label="Next three days">
          {forecast.days.filter((day) => day.date > date).slice(0, 3).map((day) => {
            const condition = describeWeather(day.code)
            return (
              <li key={day.date}>
                <Link to={`/weather#${day.date}`} className="block rounded-md p-1 hover:bg-muted">
                  <p className="text-muted-foreground">{dateLabel(day.date, { weekday: 'short' })}</p>
                  <p><span aria-label={condition.label} title={condition.label}>{condition.icon}</span>{' '}
                    <span className="font-semibold tabular-nums">{day.high}°</span>
                    <span className="tabular-nums text-muted-foreground"> / {day.low}°</span></p>
                  <p className="text-xs text-muted-foreground">{day.precip_chance}% rain</p>
                </Link>
              </li>
            )
          })}
        </ul>
        <Updated forecast={forecast} timeZone={timeZone} />
      </>}</WithForecast>
    </section>
  )
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><dt className="text-xs text-muted-foreground">{label}</dt><dd className="font-medium tabular-nums">{children}</dd></div>
}

function DayCard({ forecast, day }: { forecast: Forecast; day: DailyWeather }) {
  const condition = describeWeather(day.code)
  return (
    <section id={day.date} className="panel scroll-mt-20 space-y-4" aria-labelledby={`day-${day.date}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id={`day-${day.date}`} className="text-lg font-semibold">{dateLabel(day.date, { weekday: 'long', month: 'short', day: 'numeric' })}</h2>
          <p className="text-sm">{condition.label}</p>
        </div>
        <p className="flex items-center gap-2"><span className="text-3xl" aria-hidden="true">{condition.icon}</span>
          <span className="text-2xl font-semibold tabular-nums">{day.high}°</span>
          <span className="text-lg tabular-nums text-muted-foreground">/ {day.low}°</span></p>
      </div>
      <ul className="grid grid-cols-3 gap-2" aria-label="Morning, afternoon and evening">
        {dayParts(forecast, day.date).map((part) => {
          const partCondition = describeWeather(part.code, part.label !== 'Evening')
          return (
            <li key={part.label} className="rounded-md bg-muted p-2 text-center">
              <p className="text-xs text-muted-foreground">{part.label}</p>
              <p><span aria-label={partCondition.label} title={partCondition.label}>{partCondition.icon}</span>{' '}
                <span className="font-semibold tabular-nums">{part.temperature}°</span></p>
              <p className="text-xs tabular-nums text-muted-foreground">{part.precip_chance}% rain</p>
            </li>
          )
        })}
      </ul>
      <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        <Detail label="Rain chance">{day.precip_chance}%</Detail>
        <Detail label="Precipitation">{precipitationText(day)}</Detail>
        <Detail label="Feels like">{day.feels_high}° / {day.feels_low}°</Detail>
        <Detail label="Wind">{day.wind_max} mph {compassDirection(day.wind_direction)}, gusts {day.gust_max}</Detail>
        <Detail label="UV index">{day.uv_max}</Detail>
        {day.sunrise && day.sunset && <Detail label="Sunrise / sunset">{clockLabel(day.sunrise, true)} / {clockLabel(day.sunset, true)}</Detail>}
      </dl>
    </section>
  )
}

/** Scrolls to a day picked on the dashboard once the forecast has rendered. */
function ScrollToDay() {
  const { hash } = useLocation()
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView()
  }, [hash])
  return null
}

/** Full forecast page: today in detail, then each following day with a morning/afternoon/evening breakdown. */
export function WeatherForecast({ householdId, timeZone, localNow }: { householdId: string; timeZone: string; localNow: string }) {
  const date = localNow.slice(0, 10)
  return (
    <div className="space-y-5">
      <h1 className="text-3xl font-semibold tracking-tight">Weather</h1>
      <WithForecast householdId={householdId}>{(forecast) => {
        const todayForecast = today(forecast, date)
        return <>
          <section id="today" className="panel scroll-mt-20 space-y-4" aria-labelledby="weather-now">
            <h2 id="weather-now" className="text-lg font-semibold">Today</h2>
            <TodayNow forecast={forecast} date={date} />
            <HourlyStrip forecast={forecast} localNow={localNow} hours={24} />
            {todayForecast && <dl className="grid grid-cols-2 gap-3 border-t border-border pt-3 text-sm sm:grid-cols-4">
              <Detail label="Precipitation">{precipitationText(todayForecast)}</Detail>
              <Detail label="Humidity">{forecast.current.humidity}%</Detail>
              <Detail label="UV index">{todayForecast.uv_max}</Detail>
              <Detail label="Sunrise / sunset">{clockLabel(todayForecast.sunrise, true)} / {clockLabel(todayForecast.sunset, true)}</Detail>
            </dl>}
            <Updated forecast={forecast} timeZone={timeZone} />
          </section>
          <div id="week" className="scroll-mt-20 space-y-5">
            {forecast.days.filter((day) => day.date > date).slice(0, 7).map((day) => <DayCard key={day.date} forecast={forecast} day={day} />)}
          </div>
          <ScrollToDay />
        </>
      }}</WithForecast>
    </div>
  )
}
