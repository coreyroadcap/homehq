import { useRef, useEffect, useState } from 'react'
import { Temporal } from '@js-temporal/polyfill'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { ErrorMessage } from '@/components/ui/async-state'
import { getSupabaseClient } from '@/lib/supabase'
import { activeProfile, useDevice, type Household, type Member } from '@/features/household/household'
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
    return () => { element?.close() }
  }, [])
  const recurring = Boolean(event?.recurrence_rule && original)
  const overrideId = recurring ? event?.exceptions.find(({ original_start }) => wallTime(original_start) === original)?.override_event_id : null
  const override = overrideId ? events.find(({ id }) => id === overrideId) : undefined

  return (
    <dialog ref={dialog} aria-labelledby="event-editor-title" onCancel={(cancel) => { cancel.preventDefault(); close() }}
      className="m-auto max-h-[90dvh] w-[calc(100%_-_1.5rem)] max-w-[38rem] overflow-y-auto rounded-xl border border-border bg-card p-5 text-foreground backdrop:bg-black/55 sm:p-6">
      <div className="mb-4 flex items-center justify-between gap-4">
        <h2 id="event-editor-title" className="text-xl font-semibold">{event ? 'Edit event' : 'Add event'}</h2>
        <button className="secondary" type="button" onClick={close}>Close</button>
      </div>
      {recurring && <label className="field mb-4">Apply changes to
        <select className="control" value={scope} onChange={(change) => {
          const value = change.target.value
          if (value === 'series' || value === 'future' || value === 'occurrence') setScope(value)
        }}>
          <option value="occurrence">This occurrence</option>
          <option value="future">This and future occurrences</option>
          <option value="series">Entire series</option>
        </select>
      </label>}
      <EventForm key={scope} household={household} members={members} event={event} day={day} original={original}
        source={scope === 'occurrence' ? override ?? event : event} override={scope === 'occurrence' && Boolean(override)}
        scope={scope} close={close} />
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
}

function EventForm({ household, members, event, source, override, original, day, scope, close }: FormProps) {
  const device = useDevice(household.id)
  const queryClient = useQueryClient()
  const [newId] = useState(() => crypto.randomUUID())
  const [title, setTitle] = useState(source?.title ?? '')
  const [location, setLocation] = useState(source?.location ?? '')
  const [notes, setNotes] = useState(source?.description ?? '')
  const [allDay, setAllDay] = useState(source?.all_day ?? false)
  const initialStart = source ? (scope === 'series' || override ? source.start_wall : original ?? source.start_wall) : `${day}T09:00`
  const initialEnd = source ? (scope === 'series' || override ? source.end_wall : scheduledEnd(source, initialStart)) : `${day}T10:00`
  const [start, setStart] = useState(wallTime(initialStart).slice(0, 16))
  const [end, setEnd] = useState(wallTime(initialEnd).slice(0, 16))
  const [color, setColor] = useState(source?.color ?? '')
  const [rule, setRule] = useState(source?.recurrence_rule ?? '')
  const [memberIds, setMemberIds] = useState(source?.members.map(({ member_id }) => member_id) ?? [])
  const [reminder, setReminder] = useState(source?.reminder ? String(source.reminder.offset_minutes) : '')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const zone = source?.time_zone ?? household.time_zone

  const save = useMutation({
    mutationFn: async (remove: boolean) => {
      const supabase = await getSupabaseClient()
      if (remove && event) {
        const { error } = await supabase.rpc('delete_calendar_event', {
          p_household_id: household.id, p_event_id: event.id, p_scope: scope, p_occurrence: original,
        })
        if (error) throw new Error(error.message)
        return
      }
      const startWall = allDay ? `${start.slice(0, 10)}T00:00` : start
      const endWall = allDay ? `${end.slice(0, 10)}T00:00` : end
      if (!title.trim() || startWall >= endWall) throw new Error('Enter a title and an end after the start.')
      if (!allDay && Temporal.Instant.compare(wallInstant(startWall, zone), wallInstant(endWall, zone)) >= 0) {
        throw new Error('The end must follow the start after the time-zone change.')
      }
      const { error } = await supabase.rpc('save_calendar_event', {
        p_household_id: household.id, p_event_id: event?.id, p_occurrence: original, p_scope: scope,
        p_new_id: newId, p_created_by: activeProfile(members, device.data)?.id,
        p_data: {
          title, location, description: notes, all_day: allDay, start_wall: startWall, end_wall: endWall,
          time_zone: zone, color, recurrence_rule: rule, member_ids: memberIds,
          reminder_minutes: reminder === '' ? null : Number(reminder),
        },
      })
      if (error) throw new Error(error.message)
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: calendarKey(household.id) })
      close()
    },
  })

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

  return (
    <form className="space-y-4" onSubmit={(submit) => { submit.preventDefault(); save.mutate(false) }}>
      <label className="field">Title<input className="control" required maxLength={160} value={title}
        onChange={(change) => setTitle(change.target.value)} /></label>
      <label className="check"><input type="checkbox" checked={allDay} onChange={(change) => toggleAllDay(change.target.checked)} /> All-day event</label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="field">Start<input className="control w-full" required type={allDay ? 'date' : 'datetime-local'}
          value={allDay ? start.slice(0, 10) : start} onChange={(change) => {
            const value = change.target.value
            setStart(allDay ? `${value}T00:00` : value)
            if (allDay && value && value >= end.slice(0, 10)) setEnd(`${addDays(value, 1)}T00:00`)
          }} /></label>
        <label className="field">{allDay ? 'Last day' : 'End'}<input className="control w-full" required type={allDay ? 'date' : 'datetime-local'}
          value={allDay && end.slice(0, 10).length === 10 ? addDays(end.slice(0, 10), -1) : end}
          onChange={(change) => setEnd(allDay && change.target.value ? `${addDays(change.target.value, 1)}T00:00` : change.target.value)} /></label>
      </div>
      {!allDay && <p className="text-sm text-muted-foreground">Times are in {zone}.</p>}
      <label className="field">Location<input className="control" maxLength={240} value={location} onChange={(change) => setLocation(change.target.value)} /></label>
      <label className="field">Notes<textarea className="control" rows={2} maxLength={4000} value={notes} onChange={(change) => setNotes(change.target.value)} /></label>
      {members.some(({ active, id }) => active || memberIds.includes(id)) && <fieldset>
        <legend className="text-sm font-medium">Members <span className="font-normal text-muted-foreground">(optional)</span></legend>
        <div className="flex flex-wrap gap-x-4">
          {members.filter(({ active, id }) => active || memberIds.includes(id)).map(({ id, display_name }) => (
            <label className="check" key={id}><input type="checkbox" checked={memberIds.includes(id)} onChange={(change) => {
              setMemberIds(change.target.checked ? [...memberIds, id] : memberIds.filter((memberId) => memberId !== id))
            }} />{display_name}</label>
          ))}
        </div>
      </fieldset>}
      <div className="flex flex-wrap items-end gap-4">
        <label className="field">Event color
          <input className="control w-20" type="color" value={color || household.event_color} onChange={(change) => setColor(change.target.value)} />
        </label>
        {color && <button className="secondary" type="button" onClick={() => setColor('')}>Use household color</button>}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {scope !== 'occurrence' && <label className="field">Repeat<select className="control" value={rule} onChange={(change) => setRule(change.target.value)}>
          <option value="">Never</option><option value="FREQ=DAILY">Daily</option><option value="FREQ=WEEKLY">Weekly</option>
          <option value="FREQ=MONTHLY">Monthly on this date</option><option value="FREQ=YEARLY">Yearly</option>
        </select></label>}
        <label className="field">Reminder<select className="control" value={reminder} onChange={(change) => setReminder(change.target.value)}>
          <option value="">None</option><option value="0">At start</option><option value="10">10 minutes before</option>
          <option value="30">30 minutes before</option><option value="60">1 hour before</option><option value="1440">1 day before</option>
        </select></label>
      </div>
      {save.error && <ErrorMessage message={save.error.message} />}
      {confirmDelete ? (
        <div className="space-y-2 rounded-md border border-border p-3" role="group" aria-label="Confirm event deletion">
          <p>Delete {scope === 'future' ? 'this and future occurrences' : scope === 'occurrence' ? 'this occurrence' : event?.recurrence_rule ? 'the entire series' : 'this event'}?</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" disabled={save.isPending} onClick={() => save.mutate(true)}>Confirm deletion</Button>
            <button className="secondary" type="button" onClick={() => setConfirmDelete(false)}>Keep event</button>
          </div>
        </div>
      ) : <div className="flex flex-wrap gap-3">
        <Button disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save event'}</Button>
        {event && <button className="secondary" type="button" disabled={save.isPending} onClick={() => setConfirmDelete(true)}>Delete event</button>}
      </div>}
    </form>
  )
}
