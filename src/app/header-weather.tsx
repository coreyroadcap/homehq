import { useEffect, useId, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { Temporal } from '@js-temporal/polyfill'
import { dateLabel } from '@/features/calendar/calendar'
import { describeWeather, sixHourBlocks, today, useWeather, type Forecast } from '@/features/weather/weather'

/** 'Tomorrow morning' becomes 'Morning' so it fits a quarter of a phone screen; the order already says which day. */
const shortLabel = (label: string) => {
  const name = label.replace('Tomorrow ', '')
  return name.charAt(0).toUpperCase() + name.slice(1)
}

const range = (low: number, high: number) => (low === high ? `${low}°` : `${low}–${high}°`)

function useLocalNow(timeZone: string) {
  const [instant, setInstant] = useState(() => Temporal.Now.instant())
  useEffect(() => {
    const timer = window.setInterval(() => setInstant(Temporal.Now.instant()), 60_000)
    return () => window.clearInterval(timer)
  }, [])
  return instant.toZonedDateTimeISO(timeZone).toPlainDateTime().toString({ smallestUnit: 'minute' })
}

/**
 * Phone header weather: the current temperature at a glance. Tapping it opens a short forecast for dressing the kids
 * (now, the next 24 hours in four blocks, the next three days) with links to the full forecast pages.
 */
export function HeaderWeather({ householdId, timeZone }: { householdId: string; timeZone: string }) {
  const weather = useWeather(householdId)
  const localNow = useLocalNow(timeZone)
  const { pathname, hash } = useLocation()
  const here = pathname + hash
  // The panel belongs to the page it was opened on, so following one of its links closes it.
  const [openOn, setOpenOn] = useState<string | null>(null)
  const open = openOn === here
  const setOpen = (value: boolean) => setOpenOn(value ? here : null)
  const panelId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    function onPointer(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpenOn(null)
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpenOn(null)
    }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  if (weather.data?.status !== 'ok') return null
  const forecast = weather.data.forecast
  const { current } = forecast
  const condition = describeWeather(current.code, current.is_day)
  const day = today(forecast, localNow.slice(0, 10))
  return (
    <div ref={rootRef}>
      <button type="button" aria-expanded={open} aria-controls={panelId}
        aria-label={`Weather: ${current.temperature}°, ${condition.label}. Show forecast`}
        onClick={() => setOpen(!open)}
        className={`flex min-h-11 shrink-0 items-center gap-1 rounded-lg px-1.5 ${open ? 'bg-muted' : 'hover:bg-muted'}`}>
        <span className="text-xl leading-none min-[380px]:text-2xl" aria-hidden="true">{condition.icon}</span>
        <span className="text-left leading-tight" aria-hidden="true">
          <span className="block text-base font-semibold tabular-nums min-[380px]:text-lg">{current.temperature}°</span>
          {day && <span className="block text-xs whitespace-nowrap text-muted-foreground tabular-nums">{day.high}°/{day.low}°</span>}
        </span>
      </button>
      {open && <WeatherPanel id={panelId} forecast={forecast} localNow={localNow} />}
    </div>
  )
}

function WeatherPanel({ id, forecast, localNow }: { id: string; forecast: Forecast; localNow: string }) {
  const { current } = forecast
  const date = localNow.slice(0, 10)
  const day = today(forecast, date)
  const condition = describeWeather(current.code, current.is_day)
  return (
    <div id={id} role="region" aria-label="Weather forecast"
      className="absolute inset-x-0 top-full max-h-[calc(100dvh-8rem)] overflow-y-auto border-b border-border bg-card px-[max(1rem,env(safe-area-inset-left))] py-3 shadow-lg">
      <div className="space-y-3">
        <div className="flex items-center gap-3">
          <span className="text-4xl" aria-hidden="true">{condition.icon}</span>
          <div className="min-w-0 flex-1">
            <p className="text-2xl font-semibold tabular-nums">{current.temperature}° <span className="text-base font-normal">{condition.label}</span></p>
            <p className="text-sm text-muted-foreground tabular-nums">
              Feels like {current.feels_like}°{day && ` · ${day.precip_chance}% rain today`}
            </p>
          </div>
        </div>
        <ul className="grid grid-cols-4 gap-1.5" aria-label="Next 24 hours">
          {sixHourBlocks(forecast, localNow).map((block) => {
            const blockCondition = describeWeather(block.code, block.is_day)
            return (
              <li key={block.range} className="rounded-md bg-muted px-1 py-1.5 text-center leading-tight">
                <p className="truncate text-xs font-medium">{shortLabel(block.label)}</p>
                <p className="text-lg" aria-label={blockCondition.label} title={blockCondition.label}>{blockCondition.icon}</p>
                <p className="text-sm font-semibold tabular-nums">{range(block.low, block.high)}</p>
                <p className="text-[0.6875rem] text-muted-foreground tabular-nums">feels {range(block.feels_low, block.feels_high)}</p>
                <p className="text-[0.6875rem] text-muted-foreground tabular-nums">{block.precip_chance}% rain</p>
              </li>
            )
          })}
        </ul>
        <ul className="grid grid-cols-3 gap-1.5 text-sm" aria-label="Next three days">
          {forecast.days.filter((d) => d.date > date).slice(0, 3).map((d) => {
            const dayCondition = describeWeather(d.code)
            return (
              <li key={d.date}>
                <Link to={`/weather#${d.date}`} className="flex min-h-11 items-center gap-1.5 rounded-md border border-border px-2 py-1">
                  <span className="text-lg" aria-hidden="true">{dayCondition.icon}</span>
                  <span className="leading-tight">
                    <span className="block text-xs text-muted-foreground">{dateLabel(d.date, { weekday: 'short' })} · {d.precip_chance}%</span>
                    <span className="font-semibold tabular-nums">{d.high}°</span><span className="text-muted-foreground tabular-nums">/{d.low}°</span>
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
        <div className="grid grid-cols-2 gap-2">
          <Link to="/weather#today" className="secondary inline-flex min-h-11 items-center justify-center rounded-md text-sm font-medium">Hour by hour</Link>
          <Link to="/weather#week" className="secondary inline-flex min-h-11 items-center justify-center rounded-md text-sm font-medium">7-day forecast</Link>
        </div>
      </div>
    </div>
  )
}
