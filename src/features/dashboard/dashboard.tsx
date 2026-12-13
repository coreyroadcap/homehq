import { formatTime } from '@/lib/time-format'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { Temporal } from '@js-temporal/polyfill'
import { ErrorMessage, Loading } from '@/components/ui/async-state'
import { Button } from '@/components/ui/button'
import { CalendarEventLink } from '@/features/calendar/event-link'
import { addDays, dateLabel, eventOccurrences, occurrenceIdentity, occurrencePhase, useCalendarEvents, weekStart, type Occurrence } from '@/features/calendar/calendar'
import { usePhoneLayout } from '@/lib/use-media-query'
import { activeProfile, useDevice, useMembers, type Household, type Member } from '@/features/household/household'
import { WeatherToday } from '@/features/weather/weather-view'
import { TodayTasks } from '@/features/tasks/today-tasks'
import { MaintenanceDue } from '@/features/maintenance/maintenance-due'
import { HolidayEntry } from '@/features/calendar/holiday-entry'
import { holidaysBetween, type Holiday } from '@shared/holidays'

export function Dashboard({ household }: { household: Household }) {
  const instant = useNow()

  const phone = usePhoneLayout()
  const members = useMembers(household.id)
  const device = useDevice(household.id)
  const events = useCalendarEvents(household.id)
  const localNow = instant.toZonedDateTimeISO(household.time_zone)
  const today = localNow.toPlainDate().toString()
  const tomorrow = addDays(today, 1)
  const firstDay = weekStart(today)
  const lastDay = addDays(today, phone ? upcomingDays : 8)
  const recentEvents = events.data ? eventOccurrences(events.data, firstDay, lastDay, household.time_zone) : []
  const active = activeProfile(members.data ?? [], device.data)
  const visibleMembers = members.data?.filter(({ active, show_on_dashboard }) => active && show_on_dashboard)
  const reminderEvents = recentEvents.filter((occurrence) => {
    const reminder = occurrence.event.reminder
    if (!reminder) return false
    const due = occurrence.startInstant.subtract({ minutes: reminder.offset_minutes })
    return Temporal.Instant.compare(due, instant) <= 0
      && Temporal.Instant.compare(instant, occurrence.startInstant.add({ minutes: 1 })) < 0
  })
  const holidays = holidaysBetween(firstDay, lastDay)
  const holidaysOn = (day: string) => holidays.filter(({ date }) => date === day)
  function dailyEvents(day: string) {
    return recentEvents.filter(({ firstDay, endDay }) => day >= firstDay && day < endDay)
  }
  /** Today's list drops events that are already over, so it follows the clock. */
  const todayEvents = dailyEvents(today).filter((occurrence) => occurrencePhase(occurrence, instant) !== 'ended')
  const endedToday = dailyEvents(today).length - todayEvents.length
  function eventList(occurrences: Occurrence[], day = today) {
    return occurrences.map((occurrence) => <CalendarEventLink key={occurrenceIdentity(occurrence)}
      occurrence={occurrence} household={household} members={members.data ?? []} day={day}
      inProgress={day === today && occurrencePhase(occurrence, instant) === 'now'} />)
  }

  return (
    <div className="space-y-5 sm:space-y-7">
      {/* On phones the header already shows the house name, profile and a live clock. */}
      <h1 className="sr-only sm:hidden">{household.name}</h1>
      <div className="hidden flex-wrap items-end justify-between gap-x-5 gap-y-2 sm:flex">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-4xl">{household.name}</h1>
          <p className="mt-1 text-sm text-muted-foreground sm:mt-2 sm:text-base">{active ? `Viewing as ${active.display_name}` : 'Household overview'}</p>
        </div>
        <div>
          <time dateTime={instant.toString()} className="block text-2xl font-semibold tabular-nums sm:text-3xl">
            {formatTime(instant.epochMilliseconds, household.time_zone)}
          </time>
          <p className="text-sm text-muted-foreground">{dateLabel(today)}</p>
        </div>
      </div>
      {/* On phones the current weather and forecast live in the header. */}
      {!phone && <WeatherToday householdId={household.id} timeZone={household.time_zone}
        localNow={localNow.toPlainDateTime().toString({ smallestUnit: 'minute' })} />}
      {events.isPending ? <Loading>Loading the schedule…</Loading> : events.error
        ? <ErrorMessage message="The schedule could not be loaded." retry={() => void events.refetch()} />
        : <>
          {reminderEvents.length > 0 && <section className="panel space-y-2">
            <h2 className="text-lg font-semibold">Event reminders</h2>{eventList(reminderEvents)}
          </section>}
          {phone ? <>
            <UpcomingEvents occurrences={recentEvents} holidays={holidays} today={today} now={instant} household={household} members={members.data ?? []} />
            <TodayTasks householdId={household.id} today={today} />
            <MaintenanceDue householdId={household.id} today={today} />
          </> : <>
          <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
            {[['Today', today], ['Tomorrow', tomorrow]].map(([label, day]) => {
              const shown = day === today ? todayEvents : dailyEvents(day)
              const empty = day === today && endedToday ? 'Nothing else today.' : 'No events scheduled.'
              return (
                <section className="panel space-y-2" key={day}>
                  <h2 className="text-lg font-semibold">{label}</h2>
                  {holidaysOn(day).map((holiday) => <HolidayEntry key={holiday.name} holiday={holiday} />)}
                  {shown.length ? eventList(shown, day) : holidaysOn(day).length ? null : <p className="text-sm text-muted-foreground">{empty}</p>}
                </section>
              )
            })}
          </div>
          <div className="grid gap-3 sm:gap-4 lg:grid-cols-2">
            <TodayTasks householdId={household.id} today={today} />
            <MaintenanceDue householdId={household.id} today={today} />
          </div>
          <section className="space-y-3" aria-label="Weekly calendar">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl font-semibold">This week</h2>
              <Button asChild><Link to="/calendar">Open calendar</Link></Button>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-7">
              {Array.from({ length: 7 }, (_, index) => addDays(firstDay, index)).map((day) => (
                <section className={`min-w-0 space-y-2 rounded-lg border p-2 ${day === today ? 'border-ring bg-card' : 'border-border'} ${day !== today && !dailyEvents(day).length && !holidaysOn(day).length ? 'hidden sm:block' : ''}`}
                  key={day} aria-current={day === today ? 'date' : undefined}>
                  <h3 className="text-sm font-semibold">{dateLabel(day, { weekday: 'short', day: 'numeric' })}</h3>
                  {holidaysOn(day).map((holiday) => <HolidayEntry key={holiday.name} holiday={holiday} compact />)}
                  {dailyEvents(day).length ? dailyEvents(day).map((occurrence) => <CalendarEventLink key={occurrenceIdentity(occurrence)}
                    occurrence={occurrence} day={day} household={household} members={members.data ?? []} compact />)
                    : holidaysOn(day).length ? null : <p className="text-xs text-muted-foreground">No events</p>}
                </section>
              ))}
            </div>
          </section>
          </>}
        </>}
      {!phone && <div>
        <section className="panel space-y-3">
          <h2 className="text-lg font-semibold">Family</h2>
          {members.isPending ? <Loading>Loading members…</Loading> : members.error
            ? <ErrorMessage message="Member cards could not be loaded." retry={() => void members.refetch()} />
            : visibleMembers?.length ? <ul className="grid gap-2 sm:grid-cols-2">
              {visibleMembers.map((member) => <li key={member.id} className="rounded-md border-l-4 bg-muted p-3 font-medium"
                style={{ borderColor: member.display_color }}>{member.display_name}</li>)}
            </ul> : <p className="text-sm text-muted-foreground">No member cards yet. <Link className="underline" to="/settings/members">Manage members</Link></p>}
        </section>
      </div>}
    </div>
  )
}

/** How far ahead the phone home screen looks for events. */
const upcomingDays = 7

/**
 * Phone home screen: the coming week, today first, then each later day that has something on it.
 * An event that spans several days is listed once, on the first day shown.
 */
function UpcomingEvents({ occurrences, holidays, today, now, household, members }: {
  occurrences: Occurrence[]; holidays: Holiday[]; today: string; now: Temporal.Instant; household: Household; members: Member[]
}) {
  const byDay = new Map<string, Occurrence[]>([[today, []]])
  let endedToday = 0
  for (const occurrence of occurrences) {
    if (occurrence.endDay <= today) continue
    // Once a timed event is over it leaves the list; all-day events stay all day.
    if (occurrencePhase(occurrence, now) === 'ended') { endedToday += 1; continue }
    const day = occurrence.firstDay < today ? today : occurrence.firstDay
    byDay.set(day, [...(byDay.get(day) ?? []), occurrence])
  }
  const holidaysByDay = new Map<string, Holiday[]>()
  for (const holiday of holidays) {
    if (holiday.date < today) continue
    holidaysByDay.set(holiday.date, [...(holidaysByDay.get(holiday.date) ?? []), holiday])
  }
  const days = [...new Set([...byDay.keys(), ...holidaysByDay.keys()])].sort()
  const tomorrow = addDays(today, 1)
  return (
    <section className="space-y-3" aria-labelledby="coming-up">
      <div className="flex items-center justify-between gap-3">
        <h2 id="coming-up" className="text-xl font-semibold">Coming up</h2>
        <Link className="secondary" to={`/calendar?month=${today.slice(0, 7)}&date=${today}&add=1`}>Add event</Link>
      </div>
      <ol className="space-y-3">
        {days.map((day) => {
          const entries = byDay.get(day) ?? []
          const dayHolidays = holidaysByDay.get(day) ?? []
          const label = day === today ? 'Today' : day === tomorrow ? 'Tomorrow' : dateLabel(day, { weekday: 'long' })
          return (
            <li key={day} className="space-y-1.5" aria-current={day === today ? 'date' : undefined}>
              <h3 className="flex items-baseline gap-2 text-sm font-semibold">
                <span className={day === today ? 'text-primary' : ''}>{label}</span>
                <span className="font-normal text-muted-foreground">{dateLabel(day, { month: 'short', day: 'numeric' })}</span>
              </h3>
              {entries.length || dayHolidays.length ? <div className="space-y-1.5">
                {dayHolidays.map((holiday) => <HolidayEntry key={holiday.name} holiday={holiday} />)}
                {entries.map((occurrence) => (
                  <CalendarEventLink key={occurrenceIdentity(occurrence)} occurrence={occurrence} household={household}
                    members={members} day={day} inProgress={occurrencePhase(occurrence, now) === 'now'} />
                ))}
              </div> : <p className="rounded border border-dashed border-border px-2 py-2 text-sm text-muted-foreground">{endedToday ? 'Nothing else today.' : 'Nothing scheduled today.'}</p>}
            </li>
          )
        })}
      </ol>
      <p className="text-sm text-muted-foreground">
        {days.length === 1 ? 'Nothing else this coming week. ' : ''}
        <Link className="underline" to="/calendar">See the whole month</Link>
      </p>
    </section>
  )
}

/**
 * The current instant, refreshed every 10 seconds and again as soon as the app comes back to the
 * foreground (iOS pauses timers while the app is in the background or the phone is locked).
 */
function useNow() {
  const [instant, setInstant] = useState(() => Temporal.Now.instant())
  useEffect(() => {
    const tick = () => setInstant(Temporal.Now.instant())
    const onVisible = () => { if (document.visibilityState === 'visible') tick() }
    const timer = window.setInterval(tick, 10_000)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('pageshow', tick)
    window.addEventListener('focus', tick)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('pageshow', tick)
      window.removeEventListener('focus', tick)
    }
  }, [])
  return instant
}
