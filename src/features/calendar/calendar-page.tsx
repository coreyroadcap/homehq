import { useState } from 'react'
import { cn } from '@/lib/utils'
import { Temporal } from '@js-temporal/polyfill'
import { Link, useSearchParams } from 'react-router'
import { Button } from '@/components/ui/button'
import { ErrorMessage, Loading } from '@/components/ui/async-state'
import { dateInTimeZone } from '@/lib/local-date'
import { usePhoneLayout } from '@/lib/use-media-query'
import { useHousehold, useMembers, type Household, type Member } from '@/features/household/household'
import { CalendarEventLink } from './event-link'
import { EventEditor } from './event-editor'
import { HolidayEntry } from './holiday-entry'
import { holidayLabel, holidaysBetween, type Holiday } from '@shared/holidays'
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
  const [phoneView, setPhoneView] = useState<PhoneView>(storedPhoneView)
  function changePhoneView(view: PhoneView) {
    setPhoneView(view)
    try { localStorage.setItem(phoneViewKey, view) } catch { /* private mode: the choice lasts for this visit */ }
  }
  const entriesOn = (day: string) => occurrences.filter(({ firstDay, endDay }) => firstDay <= day && day < endDay)
  const holidays = holidaysBetween(from, to)
  const holidaysOn = (day: string) => holidays.filter(({ date }) => date === day)

  function goTo(newMonth: string) {
    setParams({ month: newMonth })
  }
  function stepMonth(increment: number) {
    goTo(Temporal.PlainYearMonth.from(month).add({ months: increment }).toString())
  }
  function selectDay(day: string) {
    setParams({ month: day.slice(0, 7), date: day }, { replace: true })
  }
  function addEvent(day: string) {
    setParams({ month, date: day, add: '1' })
  }

  return (
    <section className="space-y-4 sm:space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* On phones the tab bar already says Calendar, so the view switch takes the title's place. */}
        <h1 className={phone ? 'sr-only' : 'text-2xl font-semibold tracking-tight sm:text-3xl'}>Calendar</h1>
        {phone && <PhoneViewToggle view={phoneView} onChange={changePhoneView} />}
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
        ? <ErrorMessage message="Calendar events could not be loaded." retry={() => void events.refetch()} /> : phone && phoneView === 'month' ? (
          <PhoneMonthGrid days={days} month={month} today={today} selected={selected}
            entriesOn={entriesOn} holidaysOn={holidaysOn} selectDay={selectDay} addEvent={addEvent} household={household} members={members.data ?? []} />
        ) : phone ? (
          <MonthAgenda key={month} days={days.filter((day) => day.startsWith(month))} today={today} entriesOn={entriesOn} holidaysOn={holidaysOn}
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
                      const dayHolidays = holidaysOn(day)
                      return (
                        <td key={day} className="h-27 border-b border-r border-border p-2 align-top last:border-r-0">
                          <button type="button"
                            className={`mb-1 flex min-h-11 min-w-11 items-start rounded-md text-sm font-medium hover:bg-muted ${entries.length || dayHolidays.length ? '' : 'min-h-20 w-full'}`}
                            aria-current={day === today ? 'date' : undefined} aria-label={`Add event on ${dateLabel(day)}`} onClick={() => addEvent(day)}>
                            <span className={`grid size-11 place-items-center rounded-md ${day === today ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'}`}>{Number(day.slice(8))}</span>
                          </button>
                          <div className="space-y-1">
                            {dayHolidays.map((holiday) => <HolidayEntry key={holiday.name} holiday={holiday} compact />)}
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
        day={selected ?? today} close={() => (phone && selected ? selectDay(selected) : goTo(month))} />}
      {editing && events.data && editorEventId && !editorEvent && <ErrorMessage message="This event is no longer available." retry={() => goTo(month)} />}
      {editing && members.error && <ErrorMessage message="Event members could not be loaded." retry={() => void members.refetch()} />}
    </section>
  )
}

/** Phone layout: the month as a list of days, starting at today when viewing the current month. */
function MonthAgenda({ days, today, entriesOn, holidaysOn, addEvent, household, members }: {
  days: string[]; today: string; entriesOn: (day: string) => Occurrence[]; holidaysOn: (day: string) => Holiday[]; addEvent: (day: string) => void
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
          const dayHolidays = holidaysOn(day)
          const isToday = day === today
          return (
            <li key={day} className={`flex gap-3 p-2 ${isToday ? 'bg-card' : ''}`} aria-current={isToday ? 'date' : undefined}>
              <button type="button" aria-label={`Add event on ${dateLabel(day)}`} onClick={() => addEvent(day)}
                className={`flex w-12 shrink-0 flex-col items-center justify-center rounded-md py-1 leading-tight hover:bg-muted ${isToday ? 'bg-primary text-primary-foreground hover:bg-primary' : ''} ${entries.length || dayHolidays.length ? 'min-h-14' : 'min-h-11'}`}>
                <span className={`text-xs ${isToday ? '' : 'text-muted-foreground'}`}>{dateLabel(day, { weekday: 'short' })}</span>
                <span className="text-lg font-semibold tabular-nums">{Number(day.slice(8))}</span>
              </button>
              <div className="min-w-0 flex-1 space-y-1 self-center">
                {dayHolidays.map((holiday) => <HolidayEntry key={holiday.name} holiday={holiday} />)}
                {entries.length ? entries.map((occurrence) => (
                  <CalendarEventLink key={occurrenceIdentity(occurrence)} occurrence={occurrence}
                    day={day} household={household} members={members} />
                )) : dayHolidays.length ? null : <p className="text-sm text-muted-foreground">{isToday ? 'Nothing scheduled today' : ''}</p>}
              </div>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

type PhoneView = 'month' | 'list'
const phoneViewKey = 'homehq-calendar-phone-view'
function storedPhoneView(): PhoneView {
  try { return localStorage.getItem(phoneViewKey) === 'list' ? 'list' : 'month' } catch { return 'month' }
}

function PhoneViewToggle({ view, onChange }: { view: PhoneView; onChange: (view: PhoneView) => void }) {
  return (
    <div role="group" aria-label="Calendar view" className="grid w-36 grid-cols-2 rounded-lg bg-muted p-1 text-sm font-medium">
      {(['month', 'list'] as const).map((option) => (
        <button key={option} type="button" aria-pressed={view === option} onClick={() => onChange(option)}
          className={cn('min-h-9 rounded-md', view === option ? 'bg-background shadow-sm' : 'text-muted-foreground')}>
          {option === 'month' ? 'Month' : 'List'}
        </button>
      ))}
    </div>
  )
}

/**
 * Phone layout: a compact month grid with a colored dot per event (up to three), and the picked day's events below.
 * Tapping a day picks it; the add button under the grid adds to that day.
 */
function PhoneMonthGrid({ days, month, today, selected, entriesOn, holidaysOn, selectDay, addEvent, household, members }: {
  days: string[]; month: string; today: string; selected: string | null; entriesOn: (day: string) => Occurrence[]
  holidaysOn: (day: string) => Holiday[]
  selectDay: (day: string) => void; addEvent: (day: string) => void; household: Household; members: Member[]
}) {
  const picked = selected && days.includes(selected) ? selected : today.startsWith(month) ? today : `${month}-01`
  const entries = entriesOn(picked)
  const pickedHolidays = holidaysOn(picked)
  return (
    <div className="space-y-4">
      <div role="grid" aria-label="Monthly calendar" className="rounded-lg border border-border p-1">
        <div role="row" className="grid grid-cols-7">
          {weekdayLabels.map((label) => (
            <div role="columnheader" key={label} className="py-1 text-center text-xs font-medium text-muted-foreground">{label.slice(0, 1)}<span className="sr-only">{label.slice(1)}</span></div>
          ))}
        </div>
        {Array.from({ length: days.length / 7 }, (_, week) => (
          <div role="row" key={days[week * 7]} className="grid grid-cols-7">
            {days.slice(week * 7, week * 7 + 7).map((day) => {
              const dayEntries = entriesOn(day)
              const holiday = holidaysOn(day)[0]
              const inMonth = day.startsWith(month)
              const isPicked = day === picked
              const isToday = day === today
              return (
                <div role="gridcell" key={day} aria-selected={isPicked}>
                  <button type="button" onClick={() => selectDay(day)} aria-current={isToday ? 'date' : undefined}
                    aria-label={`${dateLabel(day)}${holiday ? `, ${holidayLabel(holiday)}` : ''}${dayEntries.length ? `, ${dayEntries.length} ${dayEntries.length === 1 ? 'event' : 'events'}` : ''}`}
                    className={cn('flex h-11 w-full flex-col items-center justify-start gap-0.5 rounded-md pt-1',
                      isPicked ? 'bg-primary text-primary-foreground' : 'hover:bg-muted', !inMonth && !isPicked && 'text-muted-foreground/60')}>
                    <span className={cn('grid size-6 place-items-center rounded-full text-sm tabular-nums',
                      isToday && !isPicked && 'font-bold text-primary ring-2 ring-primary', isToday && 'font-bold')}>{Number(day.slice(8))}</span>
                    <span className="flex h-1.5 items-center gap-0.5" aria-hidden="true">
                      {holiday && <span className="text-[0.5625rem] leading-none" title={holidayLabel(holiday)}>★</span>}
                      {dayEntries.slice(0, holiday ? 2 : 3).map((occurrence) => (
                        <span key={occurrenceIdentity(occurrence)} className={cn('size-1.5 rounded-full', isPicked && 'ring-1 ring-primary-foreground')}
                          style={{ backgroundColor: occurrence.event.color ?? household.event_color }} />
                      ))}
                      {dayEntries.length > (holiday ? 2 : 3) && <span className="text-[0.5625rem] leading-none font-semibold">+</span>}
                    </span>
                  </button>
                </div>
              )
            })}
          </div>
        ))}
      </div>
      <section className="space-y-2" aria-labelledby="picked-day" aria-live="polite">
        <div className="flex items-center justify-between gap-3">
          <h3 id="picked-day" className="font-semibold">
            {picked === today ? 'Today · ' : ''}{dateLabel(picked, { weekday: 'long', month: 'short', day: 'numeric' })}
          </h3>
          <button type="button" className="secondary" onClick={() => addEvent(picked)}>Add</button>
        </div>
        {pickedHolidays.map((holiday) => <HolidayEntry key={holiday.name} holiday={holiday} />)}
        {entries.length ? entries.map((occurrence) => (
          <CalendarEventLink key={occurrenceIdentity(occurrence)} occurrence={occurrence} day={picked} household={household} members={members} />
        )) : pickedHolidays.length ? null : <p className="rounded border border-dashed border-border px-2 py-3 text-sm text-muted-foreground">Nothing scheduled.</p>}
      </section>
    </div>
  )
}
