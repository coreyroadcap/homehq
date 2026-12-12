import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { Temporal } from '@js-temporal/polyfill'
import { Button } from '@/components/ui/button'
import { ErrorMessage, Loading } from '@/components/ui/async-state'
import { useHousehold } from '@/features/household/household'
import { WeatherForecast } from './weather-view'

function localWallTime(timeZone: string, instant = Temporal.Now.instant()) {
  return instant.toZonedDateTimeISO(timeZone).toPlainDateTime().toString({ smallestUnit: 'minute' })
}

export function WeatherPage() {
  const household = useHousehold()
  const [instant, setInstant] = useState(() => Temporal.Now.instant())
  useEffect(() => {
    const timer = window.setInterval(() => setInstant(Temporal.Now.instant()), 60_000)
    return () => window.clearInterval(timer)
  }, [])
  if (household.isPending) return <Loading>Loading the household…</Loading>
  if (household.error) return <ErrorMessage message="The household could not be loaded." retry={() => void household.refetch()} />
  if (!household.data) return <Button asChild><Link to="/settings">Set up household</Link></Button>
  const { id, time_zone } = household.data
  return <WeatherForecast householdId={id} timeZone={time_zone} localNow={localWallTime(time_zone, instant)} />
}
