import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { ErrorMessage } from '@/components/ui/async-state'
import { householdKey, type Household } from '@/features/household/household'
import { saveLocation, searchPlaces, weatherKey, type Place } from './weather'

/** Home location for the forecast. Searches towns and ZIP codes; only rounded coordinates are stored. */
export function LocationSettings({ household }: { household: Household }) {
  const queryClient = useQueryClient()
  const [query, setQuery] = useState('')
  const search = useMutation({ mutationFn: () => searchPlaces(query) })
  const save = useMutation({
    mutationFn: (place: Place | null) => saveLocation(household.id, place),
    onSuccess: async () => {
      search.reset()
      setQuery('')
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: householdKey }),
        queryClient.invalidateQueries({ queryKey: weatherKey(household.id) }),
      ])
    },
  })

  return (
    <section id="weather-location" className="panel space-y-4">
      <div>
        <h2 className="text-xl font-semibold">Weather location</h2>
        <p className="text-sm text-muted-foreground">
          {household.location_name ? `Forecasts are for ${household.location_name}.` : 'Choose your town to see the forecast on the dashboard.'}
        </p>
      </div>
      <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => { event.preventDefault(); search.mutate() }}>
        <label className="field min-w-48 flex-1">Town or ZIP code
          <input className="control" required minLength={2} maxLength={100} value={query} onChange={(event) => setQuery(event.target.value)} />
        </label>
        <Button disabled={search.isPending}>{search.isPending ? 'Searching…' : 'Search'}</Button>
      </form>
      {search.error && <ErrorMessage message={search.error.message} />}
      {search.data && (search.data.length ? <ul className="space-y-2" aria-label="Matching places">
        {search.data.map((place) => <li key={`${place.latitude},${place.longitude}`}>
          <button className="secondary w-full justify-start text-left" type="button" disabled={save.isPending} onClick={() => save.mutate(place)}>
            {place.name}
          </button>
        </li>)}
      </ul> : <p role="status" className="text-sm text-muted-foreground">No places matched. Try the town name or a ZIP code.</p>)}
      {save.error && <ErrorMessage message={save.error.message} />}
      {household.location_name && <button type="button" className="secondary" disabled={save.isPending} onClick={() => save.mutate(null)}>
        Remove location
      </button>}
    </section>
  )
}
