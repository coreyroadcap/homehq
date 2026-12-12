import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { Temporal } from '@js-temporal/polyfill'
import { ErrorMessage, Loading } from '@/components/ui/async-state'
import { Button } from '@/components/ui/button'
import { CalendarEventLink } from '@/features/calendar/event-link'
import { addDays, dateLabel, eventOccurrences, occurrenceIdentity, useCalendarEvents, weekStart, type Occurrence } from '@/features/calendar/calendar'
import { activeProfile, useDevice, useMembers, type Household } from '@/features/household/household'
import { WeatherToday } from '@/features/weather/weather-view'
import { TodayTasks } from '@/features/tasks/today-tasks'

export function Dashboard({ household }: { household: Household }) {
  const [instant, setInstant] = useState(() => Temporal.Now.instant())
  useEffect(() => {
    const timer = window.setInterval(() => setInstant(Temporal.Now.instant()), 10_000)
    return () => window.clearInterval(timer)
  }, [])

  const members = useMembers(household.id)
  const device = useDevice(household.id)
  const events = useCalendarEvents(household.id)
  const localNow = instant.toZonedDateTimeISO(household.time_zone)
  const today = localNow.toPlainDate().toString()
  const tomorrow = addDays(today, 1)
  const firstDay = weekStart(today)
  const lastDay = addDays(today, 8)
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
  function dailyEvents(day: string) {
    return recentEvents.filter(({ firstDay, endDay }) => day >= firstDay && day < endDay)
  }
  function eventList(occurrences: Occurrence[], day = today) {
    return occurrences.map((occurrence) => <CalendarEventLink key={occurrenceIdentity(occurrence)}
      occurrence={occurrence} household={household} members={members.data ?? []} day={day} />)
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
            {new Intl.DateTimeFormat(undefined, { timeStyle: 'short', timeZone: household.time_zone }).format(instant.epochMilliseconds)}
          </time>
          <p className="text-sm text-muted-foreground">{dateLabel(today)}</p>
        </div>
      </div>
      <WeatherToday householdId={household.id} timeZone={household.time_zone}
        localNow={localNow.toPlainDateTime().toString({ smallestUnit: 'minute' })} />
      {events.isPending ? <Loading>Loading the schedule…</Loading> : events.error
        ? <ErrorMessage message="The schedule could not be loaded." retry={() => void events.refetch()} />
        : <>
          {reminderEvents.length > 0 && <section className="panel space-y-2">
            <h2 className="text-lg font-semibold">Event reminders</h2>{eventList(reminderEvents)}
          </section>}
          <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
            {[['Today', today], ['Tomorrow', tomorrow]].map(([label, day]) => (
              <section className="panel space-y-2" key={day}>
                <h2 className="text-lg font-semibold">{label}</h2>
                {dailyEvents(day).length ? eventList(dailyEvents(day), day) : <p className="text-sm text-muted-foreground">No events scheduled.</p>}
              </section>
            ))}
          </div>
          <TodayTasks householdId={household.id} today={today} />
          <section className="space-y-3" aria-label="Weekly calendar">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl font-semibold">This week</h2>
              <Button asChild><Link to="/calendar">Open calendar</Link></Button>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-7">
              {Array.from({ length: 7 }, (_, index) => addDays(firstDay, index)).map((day) => (
                <section className={`min-w-0 space-y-2 rounded-lg border p-2 ${day === today ? 'border-ring bg-card' : 'border-border'} ${day !== today && !dailyEvents(day).length ? 'hidden sm:block' : ''}`}
                  key={day} aria-current={day === today ? 'date' : undefined}>
                  <h3 className="text-sm font-semibold">{dateLabel(day, { weekday: 'short', day: 'numeric' })}</h3>
                  {dailyEvents(day).length ? dailyEvents(day).map((occurrence) => <CalendarEventLink key={occurrenceIdentity(occurrence)}
                    occurrence={occurrence} day={day} household={household} members={members.data ?? []} compact />)
                    : <p className="text-xs text-muted-foreground">No events</p>}
                </section>
              ))}
            </div>
          </section>
        </>}
      <div>
        <section className="panel space-y-3">
          <h2 className="text-lg font-semibold">Family</h2>
          {members.isPending ? <Loading>Loading members…</Loading> : members.error
            ? <ErrorMessage message="Member cards could not be loaded." retry={() => void members.refetch()} />
            : visibleMembers?.length ? <ul className="grid gap-2 sm:grid-cols-2">
              {visibleMembers.map((member) => <li key={member.id} className="rounded-md border-l-4 bg-muted p-3 font-medium"
                style={{ borderColor: member.display_color }}>{member.display_name}</li>)}
            </ul> : <p className="text-sm text-muted-foreground">No member cards yet. <Link className="underline" to="/settings">Manage members</Link></p>}
        </section>
      </div>
    </div>
  )
}
