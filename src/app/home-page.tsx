import { lazy, Suspense } from 'react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { ErrorMessage, Loading } from '@/components/ui/async-state'
import { hasDatabaseConfig, useHousehold } from '@/features/household/household'

const Dashboard = lazy(async () => ({ default: (await import('@/features/dashboard/dashboard')).Dashboard }))

export function HomePage() {
  const household = useHousehold()
  if (hasDatabaseConfig && household.isPending) return <Loading>Loading the household…</Loading>
  if (household.error) return <ErrorMessage message="The household could not be loaded." retry={() => void household.refetch()} />
  if (household.data?.setup_step === 4) return (
    <Suspense fallback={<Loading>Loading the dashboard…</Loading>}>
      <Dashboard household={household.data} />
    </Suspense>
  )
  return (
    <div className="max-w-xl space-y-4">
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Home</h1>
      {hasDatabaseConfig ? <>
        <p className="text-muted-foreground">{household.data ? 'Continue your household setup.' : 'Set up your household to get started.'}</p>
        <Button asChild><Link to="/settings">{household.data ? 'Resume setup' : 'Set up household'}</Link></Button>
      </> : <p className="text-muted-foreground">Connect local Supabase to set up your household.</p>}
    </div>
  )
}
