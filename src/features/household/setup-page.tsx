import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { Button } from '@/components/ui/button'
import { ErrorMessage, Loading } from '@/components/ui/async-state'
import { apiRpc } from '@/lib/api'
import { HouseholdDetails } from './household-details'
import { householdKey, useHousehold, useMembers, type Household } from './household'
import { MembersForm } from './members-form'
import { DeviceSettings } from './device-settings'
import { LocationSettings } from '@/features/weather/location-settings'
import { TabBarSettings } from '@/features/navigation/tab-bar-settings'
import { ThemeControl } from '@/app/theme/theme-control'

const stepNames = ['Household', 'Members', 'Family schedule', 'Review']

export function SetupPage() {
  return (
    <div className="space-y-8">
      <SetupContent />
      <section className="panel max-w-3xl space-y-3">
        <h2 className="text-xl font-semibold">Feature questionnaire</h2>
        <p className="text-sm text-muted-foreground">Say which planned features HomeHQ should and shouldn’t have, then compare answers.</p>
        <Link className="secondary" to="/questionnaire">Open the questionnaire</Link>
      </section>
      <section className="panel max-w-3xl space-y-4">
        <h2 className="text-xl font-semibold">Display and sign-in</h2>
        <ThemeControl />
        <a className="secondary" href="/cdn-cgi/access/logout">Sign out</a>
      </section>
    </div>
  )
}

function SetupContent() {
  const household = useHousehold()
  if (household.isPending) return <Loading>Loading household setup…</Loading>
  if (household.error) return <ErrorMessage message={`Household setup could not be loaded. ${household.error.message}`} retry={() => void household.refetch()} />
  if (!household.data) return (
    <section className="max-w-lg space-y-5">
      <h1 className="text-3xl font-semibold">Set up your household</h1>
      <p className="text-muted-foreground">Start with a name and time zone. You can add members and events when you’re ready.</p>
      <HouseholdDetails />
    </section>
  )
  return household.data.setup_step === 4
    ? <HouseholdSettings household={household.data} />
    : <SetupSteps household={household.data} />
}

function SetupSteps({ household }: { household: Household }) {
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const requestedStep = Number(params.get('step'))
  const step = Number.isInteger(requestedStep) && requestedStep >= 1 && requestedStep <= household.setup_step
    ? requestedStep : household.setup_step
  const advance = useMutation({
    mutationFn: async (next: number) => {
      await apiRpc('advance_household_setup', { p_household_id: household.id, p_step: next })
      return next
    },
    onSuccess: async (next) => {
      await queryClient.invalidateQueries({ queryKey: householdKey })
      if (next === 4) void navigate('/')
      else setParams({ step: String(next) })
    },
  })

  return (
    <section className="max-w-3xl space-y-5">
      <h1 className="text-3xl font-semibold">Set up your household</h1>
      <ol className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted-foreground" aria-label="Setup steps">
        {stepNames.map((name, index) => (
          <li key={name} aria-current={index === step ? 'step' : undefined}>
            {index <= household.setup_step
              ? <button className="min-h-11 font-medium aria-current:text-foreground" type="button"
                onClick={() => setParams({ step: String(index || 1), ...(index === 0 ? { details: '1' } : {}) })}>{name}</button>
              : <span className="inline-flex min-h-11 items-center">{name}</span>}
          </li>
        ))}
      </ol>
      {advance.error && <ErrorMessage message={advance.error.message} />}
      {params.get('details') === '1' ? (
        <HouseholdDetails household={household} onSaved={() => setParams({ step: String(step) })} />
      ) : step === 1 ? <>
        <h2 className="text-xl font-semibold">Members</h2>
        <p className="text-muted-foreground">A member can appear on events with their dashboard card and profile switching turned off.</p>
        <MembersForm householdId={household.id} onSaved={() => advance.mutate(2)} />
        <button className="secondary" type="button" disabled={advance.isPending} onClick={() => advance.mutate(2)}>Skip members for now</button>
      </> : step === 2 ? <>
        <h2 className="text-xl font-semibold">Family schedule</h2>
        <p className="text-muted-foreground">Add events to the calendar now or return to it after setup.</p>
        <div className="flex flex-wrap gap-3">
          <Button asChild><Link to="/calendar">Open calendar</Link></Button>
          <button className="secondary" type="button" disabled={advance.isPending} onClick={() => advance.mutate(3)}>Continue to review</button>
        </div>
      </> : <>
        <h2 className="text-xl font-semibold">Review</h2>
        <Review household={household} />
        <Button disabled={advance.isPending} onClick={() => advance.mutate(4)}>{advance.isPending ? 'Saving…' : 'Finish setup'}</Button>
      </>}
    </section>
  )
}

function Review({ household }: { household: Household }) {
  const members = useMembers(household.id)
  return (
    <div className="panel space-y-2">
      <p className="font-medium">{household.name}</p>
      <p className="text-muted-foreground">{household.time_zone}</p>
      {members.isPending ? <Loading>Loading member summary…</Loading>
        : members.error ? <ErrorMessage message="The member summary could not be loaded." retry={() => void members.refetch()} />
        : <p>{members.data.filter(({ active }) => active).map(({ display_name }) => display_name).join(', ') || 'No members added yet.'}</p>}
    </div>
  )
}

function HouseholdSettings({ household }: { household: Household }) {
  return (
    <section className="max-w-3xl space-y-8">
      <h1 className="text-2xl font-semibold sm:text-3xl">Household settings</h1>
      <section className="panel space-y-4">
        <h2 className="text-xl font-semibold">Household</h2>
        <HouseholdDetails household={household} />
      </section>
      <LocationSettings household={household} />
      <section className="space-y-4">
        <h2 className="text-xl font-semibold">Members</h2>
        <MembersForm householdId={household.id} />
      </section>
      <TabBarSettings householdId={household.id} />
      <DeviceSettings householdId={household.id} />
    </section>
  )
}
