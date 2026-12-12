import { useState } from 'react'
import { Temporal } from '@js-temporal/polyfill'
import { Link, useSearchParams } from 'react-router'
import { Button } from '@/components/ui/button'
import { ErrorMessage, Loading } from '@/components/ui/async-state'
import { dateInTimeZone } from '@/lib/local-date'
import { usePhoneLayout } from '@/lib/use-media-query'
import { useHousehold, useMembers, type Household, type Member } from '@/features/household/household'
import { CalendarEventLink } from './event-link'
import { EventEditor } from './event-editor'
import { addDays, dateLabel, eventOccurrences, monthWindow, occurrenceIdentity, useCalendarEvents, type Occurrence } from './calendar'

const weekdayLabels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function validDate(value: string | null) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  try { return Temporal.PlainDate.from(value).toString() } catch { return null }
}

export function CalendarPage() {
  const household = useHousehold()
  if (household.isPending) return <Loading>Loading the calendar…</Loading>
  if (household.error) return <ErrorMessage message="The household could not be loaded." retry={() => void household.refetch()} />
  if (!household.data) return <div className="space-y-4">
    <h1 className="text-3xl font-semibold">Calendar</h1>
    <Button asChild><Link to="/settings">Set up your household</Link></Button>
  </div>
  return <HouseholdCalendar household={household.data} />
}

function HouseholdCalendar({ household }: { household: Household }) {
  const [params, setParams] = useSearchParams()
  const events = useCalendarEvents(household.id)
  const members = useMembers(household.id)
  const today = dateInTimeZone(new Date(), household.time_zone)
  const selected = validDate(params.get('date'))
  const monthParam = params.get('month')
  const pickedMonth = /^\d{4}-\d{2}$/.test(monthParam ?? '') ? validDate(`${monthParam}-01`) : null
  const month = (pickedMonth ?? selected ?? today).slice(0, 7)
  const { from, to } = monthWindow(month)
  const days: string[] = []
  for (let day = from; day < to; day = addDays(day, 1)) days.push(day)
  const editorEventId = params.get('event')
  const editorEvent = events.data?.find(({ id }) => id === editorEventId)
  const editorOccurrence = params.get('occurrence') ?? undefined
  const editing = Boolean(editorEventId || params.get('add'))
  const occurrences = events.data ? eventOccurrences(events.data, from, to, household.time_zone) : []
  const phone = usePhoneLayout()
  const entriesOn = (day: string) => occurrences.filter(({ firstDay, endDay }) => firstDay <= day && day < endDay)

  function goTo(newMonth: string) {
    setParams({ month: newMonth })
  }
  function stepMonth(increment: number) {
    goTo(Temporal.PlainYearMonth.from(month).add({ months: increment }).toString())
  }
  function addEvent(day: string) {
    setParams({ month, date: day, add: '1' })
  }

  return (
    <section className="space-y-4 sm:space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Calendar</h1>
        <div className="flex flex-wrap gap-2">
          {household.setup_step === 2 && <Link className="secondary" to="/settings">Resume setup</Link>}
          <Button onClick={() => addEvent(month === today.slice(0, 7) ? today : `${month}-01`)}>Add event</Button>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold" aria-live="polite">{dateLabel(`${month}-01`, { month: 'long', year: 'numeric' })}</h2>
        <div className="flex gap-2">
          <button className="secondary min-w-11" type="button" aria-label="Previous month" onClick={() => stepMonth(-1)}>
            <span aria-hidden="true" className="sm:hidden">‹</span><span aria-hidden="true" className="hidden sm:inline">Previous month</span>
          </button>
          <button className="secondary" type="button" onClick={() => goTo(today.slice(0, 7))}>Today</button>
          <button className="secondary min-w-11" type="button" aria-label="Next month" onClick={() => stepMonth(1)}>
            <span aria-hidden="true" className="sm:hidden">›</span><span aria-hidden="true" className="hidden sm:inline">Next month</span>
          </button>
        </div>
      </div>
      {events.isPending ? <Loading>Loading events…</Loading> : events.error
        ? <ErrorMessage message="Calendar events could not be loaded." retry={() => void events.refetch()} /> : phone ? (
          <MonthAgenda key={month} days={days.filter((day) => day.startsWith(month))} today={today} entriesOn={entriesOn}
            addEvent={addEvent} household={household} members={members.data ?? []} />
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border" tabIndex={0} role="region" aria-label="Monthly calendar">
            <table className="w-full min-w-[44rem] table-fixed border-collapse text-left">
              <thead className="border-b border-border bg-muted">
                <tr>{weekdayLabels.map((label) => <th key={label} scope="col" className="p-2 text-sm font-semibold">{label}</th>)}</tr>
              </thead>
              <tbody>
                {Array.from({ length: days.length / 7 }, (_, index) => (
                  <tr key={days[index * 7]}>
                    {days.slice(index * 7, index * 7 + 7).map((day) => {
                      const entries = entriesOn(day)
                      return (
                        <td key={day} className="h-27 border-b border-r border-border p-2 align-top last:border-r-0">
                          <button type="button"
                            className={`mb-1 flex min-h-11 min-w-11 items-start rounded-md text-sm font-medium hover:bg-muted ${entries.length ? '' : 'min-h-20 w-full'}`}
                            aria-current={day === today ? 'date' : undefined} aria-label={`Add event on ${dateLabel(day)}`} onClick={() => addEvent(day)}>
                            <span className={`grid size-11 place-items-center rounded-md ${day === today ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'}`}>{Number(day.slice(8))}</span>
                          </button>
                          <div className="space-y-1">
                            {entries.map((occurrence) => (
                            <CalendarEventLink key={occurrenceIdentity(occurrence)} occurrence={occurrence}
                              day={day} household={household} members={members.data ?? []} />
                            ))}
                          </div>
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      {editing && events.data && members.data && (!editorEventId || editorEvent) && <EventEditor
        key={`${editorEventId ?? 'new'}-${editorOccurrence ?? selected}`} household={household}
        members={members.data} events={events.data} event={editorEvent} original={editorOccurrence}
        day={selected ?? today} close={() => goTo(month)} />}
      {editing && events.data && editorEventId && !editorEvent && <ErrorMessage message="This event is no longer available." retry={() => goTo(month)} />}
      {editing && members.error && <ErrorMessage message="Event members could not be loaded." retry={() => void members.refetch()} />}
    </section>
  )
}

/** Phone layout: the month as a list of days, starting at today when viewing the current month. */
function MonthAgenda({ days, today, entriesOn, addEvent, household, members }: {
  days: string[]; today: string; entriesOn: (day: string) => Occurrence[]; addEvent: (day: string) => void
  household: Household; members: Member[]
}) {
  const startsAtToday = days.includes(today) && days[0] !== today
  const [showEarlier, setShowEarlier] = useState(false)
  const shown = startsAtToday && !showEarlier ? days.filter((day) => day >= today) : days
  return (
    <div role="region" aria-label="Monthly calendar" className="space-y-2">
      {startsAtToday && !showEarlier && (
        <button type="button" className="secondary w-full" onClick={() => setShowEarlier(true)}>Show earlier days this month</button>
      )}
      <ol className="divide-y divide-border overflow-hidden rounded-lg border border-border">
        {shown.map((day) => {
          const entries = entriesOn(day)
          const isToday = day === today
          return (
            <li key={day} className={`flex gap-3 p-2 ${isToday ? 'bg-card' : ''}`} aria-current={isToday ? 'date' : undefined}>
              <button type="button" aria-label={`Add event on ${dateLabel(day)}`} onClick={() => addEvent(day)}
                className={`flex w-12 shrink-0 flex-col items-center justify-center rounded-md py-1 leading-tight hover:bg-muted ${isToday ? 'bg-primary text-primary-foreground hover:bg-primary' : ''} ${entries.length ? 'min-h-14' : 'min-h-11'}`}>
                <span className={`text-xs ${isToday ? '' : 'text-muted-foreground'}`}>{dateLabel(day, { weekday: 'short' })}</span>
                <span className="text-lg font-semibold tabular-nums">{Number(day.slice(8))}</span>
              </button>
              <div className="min-w-0 flex-1 space-y-1 self-center">
                {entries.length ? entries.map((occurrence) => (
                  <CalendarEventLink key={occurrenceIdentity(occurrence)} occurrence={occurrence}
                    day={day} household={household} members={members} />
                )) : <p className="text-sm text-muted-foreground">{isToday ? 'Nothing scheduled today' : ''}</p>}
              </div>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
