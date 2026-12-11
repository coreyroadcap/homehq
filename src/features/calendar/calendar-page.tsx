import { Temporal } from '@js-temporal/polyfill'
import { Link, useSearchParams } from 'react-router'
import { Button } from '@/components/ui/button'
import { ErrorMessage, Loading } from '@/components/ui/async-state'
import { dateInTimeZone } from '@/lib/local-date'
import { hasDatabaseConfig, useHousehold, useMembers, type Household } from '@/features/household/household'
import { CalendarEventLink } from './event-link'
import { EventEditor } from './event-editor'
import { addDays, dateLabel, eventOccurrences, monthWindow, occurrenceIdentity, useCalendarEvents } from './calendar'

const weekdayLabels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function validDate(value: string | null) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  try { return Temporal.PlainDate.from(value).toString() } catch { return null }
}

export function CalendarPage() {
  const household = useHousehold()
  if (!hasDatabaseConfig) return <ErrorMessage message="Configure local Supabase in .env.local to open the calendar." />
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
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-semibold tracking-tight">Calendar</h1>
        <div className="flex flex-wrap gap-2">
          {household.setup_step === 2 && <Link className="secondary" to="/settings">Resume setup</Link>}
          <Button onClick={() => addEvent(month === today.slice(0, 7) ? today : `${month}-01`)}>Add event</Button>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold" aria-live="polite">{dateLabel(`${month}-01`, { month: 'long', year: 'numeric' })}</h2>
        <div className="flex flex-wrap gap-2">
          <button className="secondary" type="button" onClick={() => stepMonth(-1)}>Previous month</button>
          <button className="secondary" type="button" onClick={() => goTo(today.slice(0, 7))}>Today</button>
          <button className="secondary" type="button" onClick={() => stepMonth(1)}>Next month</button>
        </div>
      </div>
      {events.isPending ? <Loading>Loading events…</Loading> : events.error
        ? <ErrorMessage message="Calendar events could not be loaded." retry={() => void events.refetch()} /> : (
          <div className="overflow-x-auto rounded-lg border border-border" tabIndex={0} role="region" aria-label="Monthly calendar">
            <table className="w-full min-w-[44rem] table-fixed border-collapse text-left">
              <thead className="border-b border-border bg-muted">
                <tr>{weekdayLabels.map((label) => <th key={label} scope="col" className="p-2 text-sm font-semibold">{label}</th>)}</tr>
              </thead>
              <tbody>
                {Array.from({ length: days.length / 7 }, (_, index) => (
                  <tr key={days[index * 7]}>
                    {days.slice(index * 7, index * 7 + 7).map((day) => {
                      const entries = occurrences.filter(({ firstDay, endDay }) => firstDay <= day && day < endDay)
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
