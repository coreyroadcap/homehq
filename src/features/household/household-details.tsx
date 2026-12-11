import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { ErrorMessage } from '@/components/ui/async-state'
import { getSupabaseClient } from '@/lib/supabase'
import { householdKey, type Household } from './household'

export function HouseholdDetails({ household, onSaved }: { household?: Household; onSaved?: () => void }) {
  const queryClient = useQueryClient()
  const [name, setName] = useState(household?.name ?? '')
  const [zone, setZone] = useState(household?.time_zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone)
  const [color, setColor] = useState(household?.event_color ?? '#14654c')
  const zones = Intl.supportedValuesOf('timeZone')
  const save = useMutation({
    mutationFn: async () => {
      const settings = { p_name: name, p_time_zone: zone.trim(), p_event_color: color }
      const supabase = await getSupabaseClient()
      const { error } = household
        ? await supabase.rpc('save_household_details', { ...settings, p_household_id: household.id })
        : await supabase.rpc('initialize_household', settings)
      if (error) throw new Error(error.message)
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: householdKey })
      onSaved?.()
    },
  })

  return (
    <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); save.mutate() }}>
      <label className="field">Household name
        <input className="control" required maxLength={100} value={name} onChange={(event) => setName(event.target.value)} />
      </label>
      <label className="field">Household time zone
        <input className="control" list="homehq-time-zones" required value={zone} onChange={(event) => setZone(event.target.value)} />
        <datalist id="homehq-time-zones">{['UTC', ...zones].map((name) => <option key={name} value={name} />)}</datalist>
      </label>
      <label className="field">Default event color
        <input className="control w-24" type="color" value={color} onChange={(event) => setColor(event.target.value)} />
      </label>
      {save.error && <ErrorMessage message={save.error.message} />}
      <Button disabled={save.isPending}>{save.isPending ? 'Saving…' : household ? 'Save household' : 'Continue'}</Button>
    </form>
  )
}
