import { useRef, useEffect, useState, type ReactNode } from 'react'
import { Temporal } from '@js-temporal/polyfill'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ErrorMessage } from '@/components/ui/async-state'
import { apiRpc } from '@/lib/api'
import { activeProfile, useDevice, type Household, type Member } from '@/features/household/household'
import {
  buildRule, dayNames, defaultRepeat, monthlyLabel, monthlyModes, parseRule, repeatLabel, repeatSummary, untilFromStop,
  weekday, type Frequency, type Repeat,
} from '@shared/recurrence'
import { addDays, calendarKey, scheduledEnd, wallInstant, wallTime, type CalendarEvent, type Scope } from './calendar'

export function EventEditor({ household, members, events, event, original, day, close }: {
  household: Household
  members: Member[]
  events: CalendarEvent[]
  event?: CalendarEvent
  original?: string
  day: string
  close: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [scope, setScope] = useState<Scope>(event?.recurrence_rule && original ? 'occurrence' : 'series')
  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    // Start in the title for a new event; otherwise on the heading, so no button shows a focus ring.
    const start = element?.querySelector<HTMLElement>('[data-autofocus]') ?? element?.querySelector<HTMLElement>('#event-editor-title')
    start?.focus()
    return () => { element?.close() }
  }, [])
  const recurring = Boolean(event?.recurrence_rule && original)
  const overrideId = recurring ? event?.exceptions.find(({ original_start }) => wallTime(original_start) === original)?.override_event_id : null
  const override = overrideId ? events.find(({ id }) => id === overrideId) : undefined

  const scopePicker = recurring && <Group>
    <label className="flex min-h-12 items-center justify-between gap-3 px-4">
      <span className="text-sm text-muted-foreground">Apply changes to</span>
      <select className="min-w-0 bg-transparent text-right text-base" value={scope} onChange={(change) => {
        const value = change.target.value
        if (value === 'series' || value === 'future' || value === 'occurrence') setScope(value)
      }}>
        <option value="occurrence">This occurrence</option>
        <option value="future">This and future</option>
        <option value="series">Entire series</option>
      </select>
    </label>
  </Group>

  return (
    <dialog ref={dialog} aria-labelledby="event-editor-title" onCancel={(cancel) => { cancel.preventDefault(); close() }}
      className="m-0 h-dvh max-h-none w-full max-w-none overflow-y-auto overscroll-contain bg-background p-0 text-foreground backdrop:bg-black/55 sm:m-auto sm:h-auto sm:max-h-[90dvh] sm:w-[calc(100%_-_1.5rem)] sm:max-w-[34rem] sm:rounded-xl sm:border sm:border-border">
      <EventForm key={scope} household={household} members={members} event={event} day={day} original={original}
        source={scope === 'occurrence' ? override ?? event : event} override={scope === 'occurrence' && Boolean(override)}
        scope={scope} close={close} scopePicker={scopePicker} />
    </dialog>
  )
}

type FormProps = {
  household: Household
  members: Member[]
  event?: CalendarEvent
  source?: CalendarEvent
  override: boolean
  original?: string
  day: string
  scope: Scope
  close: () => void
  scopePicker: ReactNode
}

const wallMinutes = (from: string, to: string) => Temporal.PlainDateTime.from(from).until(to, { largestUnit: 'minute' }).total('minutes')
const shiftWall = (value: string, minutes: number) => Temporal.PlainDateTime.from(value).add({ minutes }).toString({ smallestUnit: 'minute' })
const plural = (count: number, unit: string) => `${count} ${unit}${count === 1 ? '' : 's'}`

function durationLabel(start: string, end: string, allDay: boolean) {
  if (allDay) {
    const days = Temporal.PlainDate.from(start.slice(0, 10)).until(end.slice(0, 10)).days
    return days > 0 ? plural(days, 'day') : null
  }
  const total = wallMinutes(start, end)
  if (!(total > 0)) return null
  const days = Math.floor(total / 1440)
  const hours = Math.floor((total % 1440) / 60)
  const minutes = total % 60
  return [days && plural(days, 'day'), hours && plural(hours, 'hour'), minutes && `${minutes} min`].filter(Boolean).join(' ')
}

function dayText(date: string) {
  if (date.length !== 10) return 'Pick a date'
  return new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${date}T00:00:00Z`))
}

function timeText(time: string) {
  if (!/^\d\d:\d\d/.test(time)) return 'Pick a time'
  return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' })
    .format(new Date(`2000-01-01T${time.slice(0, 5)}:00Z`))
}

function openPicker(input: HTMLInputElement) {
  try { input.showPicker?.() } catch { /* Some browsers only open pickers from a direct tap. */ }
}

function EventForm({ household, members, event, source, override, original, day, scope, close, scopePicker }: FormProps) {
  const device = useDevice(household.id)
  const queryClient = useQueryClient()
  const [newId] = useState(() => crypto.randomUUID())
  const [screen, setScreen] = useState<'event' | 'repeat'>('event')
  const [title, setTitle] = useState(source?.title ?? '')
  const [location, setLocation] = useState(source?.location ?? '')
  const [notes, setNotes] = useState(source?.description ?? '')
  const [allDay, setAllDay] = useState(source?.all_day ?? false)
  const initialStart = source ? (scope === 'series' || override ? source.start_wall : original ?? source.start_wall) : `${day}T09:00`
  const initialEnd = source ? (scope === 'series' || override ? source.end_wall : scheduledEnd(source, initialStart)) : `${day}T10:00`
  const [start, setStart] = useState(wallTime(initialStart).slice(0, 16))
  const [end, setEnd] = useState(wallTime(initialEnd).slice(0, 16))
  const [color, setColor] = useState(source?.color ?? '')
  const [repeat, setRepeat] = useState<Repeat | null>(() => parseRule(source?.recurrence_rule, start.slice(0, 10)))
  const [until, setUntil] = useState<string | null>(() => source?.recurrence_rule
    ? untilFromStop(source.recurrence_stop, source.start_wall) : null)
  const [untilTouched, setUntilTouched] = useState(false)
  const [memberIds, setMemberIds] = useState(source?.members.map(({ member_id }) => member_id) ?? [])
  const [reminder, setReminder] = useState(source?.reminder ? String(source.reminder.offset_minutes) : '')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const zone = source?.time_zone ?? household.time_zone
  const startDate = start.slice(0, 10)
  const canRepeat = scope !== 'occurrence'
  const duration = durationLabel(start, end, allDay)

  const save = useMutation({
    mutationFn: async (remove: boolean) => {
      if (remove && event) {
        await apiRpc('delete_calendar_event', {
          p_household_id: household.id, p_event_id: event.id, p_scope: scope, p_occurrence: original,
        })
        return
      }
      const startWall = allDay ? `${start.slice(0, 10)}T00:00` : start
      const endWall = allDay ? `${end.slice(0, 10)}T00:00` : end
      if (!title.trim()) throw new Error('Enter a title for the event.')
      if (startWall >= endWall) throw new Error('The end must be after the start.')
      if (!allDay && Temporal.Instant.compare(wallInstant(startWall, zone), wallInstant(endWall, zone)) >= 0) {
        throw new Error('The end must follow the start after the time-zone change.')
      }
      const rule = canRepeat && repeat ? buildRule(repeat, startDate) : ''
      if (rule && until && until < startDate) throw new Error('The repeat must end on or after the start date.')
      await apiRpc('save_calendar_event', {
        p_household_id: household.id, p_event_id: event?.id, p_occurrence: original, p_scope: scope,
        p_new_id: newId, p_created_by: activeProfile(members, device.data)?.id,
        p_data: {
          title, location, description: notes, all_day: allDay, start_wall: startWall, end_wall: endWall,
          time_zone: zone, color, recurrence_rule: rule, member_ids: memberIds,
          reminder_minutes: reminder === '' ? null : Number(reminder),
          ...(canRepeat && (untilTouched || !event) ? { recurrence_until: rule ? until : null } : {}),
        },
      })
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: calendarKey(household.id) })
      close()
    },
  })

  /** Moving the start keeps the event's length, like most calendar apps. */
  function moveStart(next: string) {
    if (!next) return
    const length = allDay ? 0 : wallMinutes(start, end)
    if (allDay) {
      const days = Math.max(1, Temporal.PlainDate.from(start.slice(0, 10)).until(end.slice(0, 10)).days)
      setEnd(`${addDays(next.slice(0, 10), days)}T00:00`)
    } else {
      setEnd(shiftWall(next, length > 0 ? length : 60))
    }
    // A weekly repeat on just the old weekday follows the start to its new weekday.
    if (repeat?.frequency === 'WEEKLY' && repeat.days.length === 1 && repeat.days[0] === weekday(start)) {
      setRepeat({ ...repeat, days: [weekday(next)] })
    }
    setStart(next)
  }

  function toggleAllDay(checked: boolean) {
    if (checked) {
      const startDay = start.slice(0, 10)
      const endDay = end.slice(0, 10)
      const exclusive = end.slice(11) === '00:00' && endDay > startDay ? endDay : addDays(endDay || startDay, 1)
      setEnd(`${exclusive > startDay ? exclusive : addDays(startDay, 1)}T00:00`)
    } else {
      const firstDay = start.slice(0, 10)
      const lastDay = addDays(end.slice(0, 10), -1)
      setStart(`${firstDay}T09:00`)
      setEnd(`${lastDay < firstDay ? firstDay : lastDay}T10:00`)
    }
    setAllDay(checked)
  }

  const endDate = allDay && end.slice(0, 10).length === 10 ? addDays(end.slice(0, 10), -1) : end.slice(0, 10)
  const shownMembers = members.filter(({ active, id }) => active || memberIds.includes(id))
  const heading = event ? 'Edit event' : 'New event'

  return (
    <form className="min-h-full pb-[max(1.5rem,env(safe-area-inset-bottom))]" onSubmit={(submit) => { submit.preventDefault(); save.mutate(false) }}>
      {screen === 'repeat' ? (
        <SheetHeader title="Repeat" titleId="event-editor-title"
          left={<IconButton label="Back to event" onClick={() => setScreen('event')}><path d="M15 5l-7 7 7 7" /></IconButton>}
          right={<button type="button" className="min-h-11 px-2 text-base font-semibold text-primary" onClick={() => setScreen('event')}>Done</button>} />
      ) : (
        <SheetHeader title={heading} titleId="event-editor-title"
          left={<IconButton label="Close" onClick={close}><path d="M6 6l12 12M18 6L6 18" /></IconButton>}
          right={<IconButton label="Save event" type="submit" disabled={save.isPending} primary>
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </IconButton>} />
      )}

      <div className="space-y-5 px-3 pt-4 sm:px-5">
        {save.error && <ErrorMessage message={save.error.message} />}

        {screen === 'repeat' ? (
          <RepeatScreen repeat={repeat} setRepeat={setRepeat} until={until} startDate={startDate}
            setUntil={(value) => { setUntil(value); setUntilTouched(true) }} />
        ) : <>
          {scopePicker}

          <Group>
            <div className="flex min-h-14 items-center gap-3 px-4">
              <label className="relative grid size-6 shrink-0 cursor-pointer place-items-center" title="Event color">
                <span aria-hidden="true" className="size-3.5 rounded-full" style={{ background: color || household.event_color }} />
                <input aria-label="Event color" type="color" className="absolute inset-0 size-full cursor-pointer opacity-0"
                  value={color || household.event_color} onChange={(change) => setColor(change.target.value)} />
              </label>
              <input aria-label="Title" placeholder="Title" required data-autofocus={event ? undefined : ''} maxLength={160} value={title}
                className="min-w-0 flex-1 bg-transparent py-3 text-lg outline-none placeholder:text-muted-foreground"
                onChange={(change) => setTitle(change.target.value)} />
              {color && <button type="button" className="shrink-0 text-sm text-muted-foreground underline" onClick={() => setColor('')}>
                Default color
              </button>}
            </div>
          </Group>

          {shownMembers.length > 0 && <Group>
            <fieldset className="px-4 py-3">
              <legend className="sr-only">People</legend>
              <div className="mb-2 flex items-center gap-3 text-base">
                <RowIcon><circle cx="9" cy="8" r="3.2" /><path d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5" /><circle cx="17" cy="9" r="2.4" /><path d="M16 14.2c2.3.1 4 1.6 4.5 4.3" /></RowIcon>
                People
              </div>
              <div className="flex flex-wrap gap-2">
                {shownMembers.map(({ id, display_name, display_color }) => {
                  const checked = memberIds.includes(id)
                  return (
                    <label key={id} className={`inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full border px-3 text-sm ${checked ? 'border-transparent text-foreground' : 'border-border text-muted-foreground'}`}
                      style={checked ? { background: `color-mix(in oklab, ${display_color} 28%, transparent)`, borderColor: display_color } : undefined}>
                      <input type="checkbox" className="size-4 accent-primary" checked={checked} onChange={(change) => {
                        setMemberIds(change.target.checked ? [...memberIds, id] : memberIds.filter((memberId) => memberId !== id))
                      }} />
                      <span aria-hidden="true" className="size-2.5 rounded-full" style={{ background: display_color }} />
                      {display_name}
                    </label>
                  )
                })}
              </div>
            </fieldset>
          </Group>}

          <Group>
            <label className="flex min-h-14 cursor-pointer items-center gap-3 px-4">
              <RowIcon><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></RowIcon>
              <span className="flex-1 text-base">All day</span>
              <input type="checkbox" role="switch" aria-label="All day" checked={allDay}
                onChange={(change) => toggleAllDay(change.target.checked)}
                className="relative h-7 w-12 shrink-0 cursor-pointer appearance-none rounded-full bg-muted transition-colors before:absolute before:left-0.5 before:top-0.5 before:size-6 before:rounded-full before:bg-white before:shadow before:transition-transform checked:bg-primary checked:before:translate-x-5" />
            </label>
            <div className="grid grid-cols-2 border-t border-border">
              <DateTimeColumn label="Start" date={startDate} time={start.slice(11, 16)} allDay={allDay}
                onDate={(value) => moveStart(`${value}T${allDay ? '00:00' : start.slice(11, 16)}`)}
                onTime={(value) => moveStart(`${startDate}T${value}`)} />
              <DateTimeColumn label={allDay ? 'Last day' : 'End'} date={endDate} time={end.slice(11, 16)} allDay={allDay} divider
                onDate={(value) => setEnd(allDay ? `${addDays(value, 1)}T00:00` : `${value}T${end.slice(11, 16)}`)}
                onTime={(value) => setEnd(`${end.slice(0, 10)}T${value}`)} />
            </div>
            <p className="border-t border-border px-4 py-2.5 text-sm text-muted-foreground" aria-live="polite">
              {duration ? `Duration: ${duration}` : 'The end must be after the start.'}
              {!allDay && zone !== Intl.DateTimeFormat().resolvedOptions().timeZone && ` · Times in ${zone}`}
            </p>
            {canRepeat && <button type="button" onClick={() => setScreen('repeat')}
              className="flex min-h-14 w-full items-center gap-3 border-t border-border px-4 text-left">
              <RowIcon><path d="M17 3.5l3 3-3 3" /><path d="M4 11.5V10a3.5 3.5 0 013.5-3.5H20" /><path d="M7 20.5l-3-3 3-3" /><path d="M20 12.5V14a3.5 3.5 0 01-3.5 3.5H4" /></RowIcon>
              <span className="flex-1 text-base">Repeat</span>
              <span className="text-base text-muted-foreground">{repeatLabel(repeat)}</span>
              <Chevron />
            </button>}
            {canRepeat && repeat && <p className="-mt-2 px-4 pb-3 pl-13 text-sm text-muted-foreground">{repeatSummary(repeat, startDate, until)}</p>}
            <label className="flex min-h-14 items-center gap-3 border-t border-border px-4">
              <RowIcon><path d="M6 16.5V11a6 6 0 0112 0v5.5l1.5 2h-15z" /><path d="M10 20.5a2 2 0 004 0" /></RowIcon>
              <span className="flex-1 text-base">Reminder</span>
              <select aria-label="Reminder" className="min-w-0 bg-transparent text-right text-base text-muted-foreground" value={reminder}
                onChange={(change) => setReminder(change.target.value)}>
                <option value="">None</option><option value="0">At start</option><option value="10">10 min before</option>
                <option value="30">30 min before</option><option value="60">1 hour before</option><option value="1440">1 day before</option>
              </select>
            </label>
          </Group>

          <Group>
            <label className="flex min-h-14 items-center gap-3 px-4">
              <RowIcon><path d="M12 21s6.5-6 6.5-11a6.5 6.5 0 00-13 0c0 5 6.5 11 6.5 11z" /><circle cx="12" cy="10" r="2.3" /></RowIcon>
              <input aria-label="Location" placeholder="Location" maxLength={240} value={location}
                className="min-w-0 flex-1 bg-transparent py-3 text-base outline-none placeholder:text-foreground"
                onChange={(change) => setLocation(change.target.value)} />
            </label>
            <label className="flex items-start gap-3 border-t border-border px-4 py-3">
              <span className="pt-0.5"><RowIcon><path d="M4 6.5h16M4 10.5h16M4 14.5h16M4 18.5h10" /></RowIcon></span>
              <textarea aria-label="Description" placeholder="Description" rows={notes ? 3 : 1} maxLength={4000} value={notes}
                className="min-h-8 min-w-0 flex-1 resize-y bg-transparent text-base outline-none placeholder:text-foreground"
                onChange={(change) => setNotes(change.target.value)} />
            </label>
          </Group>

          {event && (confirmDelete ? (
            <Group>
              <div className="space-y-3 p-4" role="group" aria-label="Confirm event deletion">
                <p>Delete {scope === 'future' ? 'this and future occurrences' : scope === 'occurrence' ? 'this occurrence' : event.recurrence_rule ? 'the entire series' : 'this event'}?</p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={save.isPending} onClick={() => save.mutate(true)}
                    className="inline-flex min-h-11 items-center rounded-md bg-red-600 px-4 text-sm font-semibold text-white disabled:opacity-50">Confirm deletion</button>
                  <button className="secondary" type="button" onClick={() => setConfirmDelete(false)}>Keep event</button>
                </div>
              </div>
            </Group>
          ) : (
            <Group>
              <button type="button" disabled={save.isPending} onClick={() => setConfirmDelete(true)}
                className="min-h-12 w-full px-4 text-center text-base font-medium text-red-600 dark:text-red-400">Delete event</button>
            </Group>
          ))}
        </>}
      </div>
    </form>
  )
}

const frequencyOptions: { value: Frequency | null; label: string }[] = [
  { value: null, label: 'None' }, { value: 'DAILY', label: 'Daily' }, { value: 'WEEKLY', label: 'Weekly' },
  { value: 'MONTHLY', label: 'Monthly' }, { value: 'YEARLY', label: 'Yearly' },
]
const units: Record<Frequency, string> = { DAILY: 'day', WEEKLY: 'week', MONTHLY: 'month', YEARLY: 'year' }

function RepeatScreen({ repeat, setRepeat, until, setUntil, startDate }: {
  repeat: Repeat | null
  setRepeat: (repeat: Repeat | null) => void
  until: string | null
  setUntil: (until: string | null) => void
  startDate: string
}) {
  const startDay = weekday(startDate)
  const modes = monthlyModes(startDate)
  const defaultUntil = Temporal.PlainDate.from(startDate).add({ months: 6 }).toString()
  return <>
    <Group>
      <div role="radiogroup" aria-label="Repeat frequency">
        {frequencyOptions.map(({ value, label }, index) => {
          const checked = (repeat?.frequency ?? null) === value
          return (
            <button key={label} type="button" role="radio" aria-checked={checked}
              onClick={() => setRepeat(value ? (repeat?.frequency === value ? repeat : { ...defaultRepeat(value, startDate), interval: repeat?.interval ?? 1 }) : null)}
              className={`flex min-h-13 w-full items-center justify-between px-4 text-left text-base ${index ? 'border-t border-border' : ''}`}>
              {label}
              {checked && <Check />}
            </button>
          )
        })}
      </div>
    </Group>

    {repeat && <>
      <Group>
        <div className="flex min-h-14 items-center justify-between gap-3 px-4">
          <span className="text-base" id="repeat-interval-label">Every</span>
          <div className="flex items-center gap-2" role="group" aria-labelledby="repeat-interval-label">
            <StepButton label="Fewer" disabled={repeat.interval <= 1}
              onClick={() => setRepeat({ ...repeat, interval: Math.max(1, repeat.interval - 1) })}>−</StepButton>
            <input aria-label="Interval" inputMode="numeric" className="w-12 rounded-md bg-muted py-1.5 text-center text-base"
              value={repeat.interval} onChange={(change) => {
                const value = Number(change.target.value.replace(/\D/g, '').slice(0, 2))
                setRepeat({ ...repeat, interval: Math.min(99, Math.max(1, value || 1)) })
              }} />
            <StepButton label="More" disabled={repeat.interval >= 99}
              onClick={() => setRepeat({ ...repeat, interval: Math.min(99, repeat.interval + 1) })}>+</StepButton>
            <span className="w-16 text-base text-muted-foreground">{units[repeat.frequency]}{repeat.interval === 1 ? '' : 's'}</span>
          </div>
        </div>

        {repeat.frequency === 'WEEKLY' && <div className="border-t border-border px-4 py-3">
          <p className="mb-2 text-sm text-muted-foreground" id="repeat-days-label">On days</p>
          <div className="flex justify-between gap-1" role="group" aria-labelledby="repeat-days-label">
            {dayNames.map((name, dayIndex) => {
              const days = repeat.days.length ? repeat.days : [startDay]
              const on = days.includes(dayIndex)
              return (
                <button key={name} type="button" aria-label={name} aria-pressed={on}
                  onClick={() => {
                    const next = on ? days.filter((day) => day !== dayIndex) : [...days, dayIndex]
                    setRepeat({ ...repeat, days: next.length ? next.sort((a, b) => a - b) : [startDay] })
                  }}
                  className={`grid size-10 place-items-center rounded-full text-sm font-semibold ${on ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground'}`}>
                  {name[0]}
                </button>
              )
            })}
          </div>
        </div>}

        {repeat.frequency === 'MONTHLY' && <div role="radiogroup" aria-label="Day of the month" className="border-t border-border">
          {modes.map((mode, index) => {
            const checked = (modes.includes(repeat.monthly) ? repeat.monthly : 'day') === mode
            return (
              <button key={mode} type="button" role="radio" aria-checked={checked} onClick={() => setRepeat({ ...repeat, monthly: mode })}
                className={`flex min-h-13 w-full items-center justify-between px-4 text-left text-base ${index ? 'border-t border-border' : ''}`}>
                {monthlyLabel(mode, startDate)}
                {checked && <Check />}
              </button>
            )
          })}
        </div>}
      </Group>

      <Group>
        <div role="radiogroup" aria-label="Repeat until">
          <button type="button" role="radio" aria-checked={!until} onClick={() => setUntil(null)}
            className="flex min-h-13 w-full items-center justify-between px-4 text-left text-base">
            Forever{!until && <Check />}
          </button>
          <button type="button" role="radio" aria-checked={Boolean(until)} onClick={() => { if (!until) setUntil(defaultUntil) }}
            className="flex min-h-13 w-full items-center justify-between border-t border-border px-4 text-left text-base">
            Until a date{until && <Check />}
          </button>
        </div>
        {until && <label className="flex min-h-13 items-center justify-between gap-3 border-t border-border px-4">
          <span className="text-base">Last day</span>
          <input aria-label="Repeat until date" type="date" className="rounded-md bg-muted px-2 py-1.5 text-base" min={startDate}
            value={until} onChange={(change) => change.target.value && setUntil(change.target.value)} />
        </label>}
      </Group>
    </>}

    <p className="px-2 text-sm text-muted-foreground" aria-live="polite">{repeatSummary(repeat, startDate, repeat ? until : null)}</p>
  </>
}

function DateTimeColumn({ label, date, time, allDay, divider, onDate, onTime }: {
  label: string; date: string; time: string; allDay: boolean; divider?: boolean
  onDate: (value: string) => void; onTime: (value: string) => void
}) {
  return (
    <div className={`min-w-0 px-4 py-3 ${divider ? 'border-l border-border' : ''}`}>
      <p className="text-sm text-muted-foreground">{label}</p>
      <label className="relative block rounded-md focus-within:outline-2 focus-within:outline-ring">
        <span className="block truncate py-1 text-lg">{dayText(date)}</span>
        <input aria-label={`${label} date`} type="date" required value={date}
          className="absolute inset-0 size-full cursor-pointer opacity-0" onClick={(click) => openPicker(click.currentTarget)}
          onChange={(change) => change.target.value && onDate(change.target.value)} />
      </label>
      {!allDay && <label className="relative block rounded-md focus-within:outline-2 focus-within:outline-ring">
        <span className="block truncate py-0.5 text-lg">{timeText(time)}</span>
        <input aria-label={`${label} time`} type="time" required value={time}
          className="absolute inset-0 size-full cursor-pointer opacity-0" onClick={(click) => openPicker(click.currentTarget)}
          onChange={(change) => change.target.value && onTime(change.target.value)} />
      </label>}
    </div>
  )
}

function SheetHeader({ title, titleId, left, right }: { title: string; titleId: string; left: ReactNode; right: ReactNode }) {
  return (
    <header className="sticky top-0 z-10 grid grid-cols-[3rem_1fr_3rem] items-center border-b border-border bg-card/95 px-2 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] backdrop-blur sm:pt-2">
      <div className="justify-self-start">{left}</div>
      <h2 id={titleId} tabIndex={-1} className="text-center text-lg font-semibold outline-none">{title}</h2>
      <div className="justify-self-end">{right}</div>
    </header>
  )
}

function IconButton({ label, children, onClick, type = 'button', disabled, primary }: {
  label: string; children: ReactNode; onClick?: () => void; type?: 'button' | 'submit'; disabled?: boolean; primary?: boolean
}) {
  return (
    <button type={type} aria-label={label} title={label} onClick={onClick} disabled={disabled}
      className={`grid size-11 place-items-center rounded-full hover:bg-muted disabled:opacity-50 ${primary ? 'text-primary' : 'text-foreground'}`}>
      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{children}</svg>
    </button>
  )
}

function StepButton({ label, children, onClick, disabled }: { label: string; children: ReactNode; onClick: () => void; disabled: boolean }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} disabled={disabled}
      className="grid size-9 place-items-center rounded-full bg-muted text-lg font-semibold disabled:opacity-40">{children}</button>
  )
}

function Group({ children }: { children: ReactNode }) {
  return <div className="overflow-hidden rounded-xl border border-border bg-card">{children}</div>
}

function RowIcon({ children }: { children: ReactNode }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" className="size-6 shrink-0 text-muted-foreground" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">{children}</svg>
}

function Chevron() {
  return <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5 shrink-0 text-muted-foreground" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 5l7 7-7 7" /></svg>
}

function Check() {
  return <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5 text-primary" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
}
