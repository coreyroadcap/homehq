import { Link, useParams } from 'react-router'
import { ErrorMessage, Loading } from '@/components/ui/async-state'
import { cn } from '@/lib/utils'
import { useHousehold, type Household } from '@/features/household/household'
import { WeekPlanner } from '@/features/tasks/tasks-page'
import { ProjectsBoard } from '@/features/projects/projects-page'
import { UpkeepBoard } from '@/features/maintenance/maintenance-page'

// To-do holds what used to be three tabs: the weekly plan (Tasks), house projects with their steps, and
// recurring upkeep (Maintenance). Each view keeps its own address so links and the back button work.
const views = [
  { key: 'week', path: '/todo', label: 'This week', blurb: 'Pick what gets done this week. Put it on a day if you like.' },
  { key: 'projects', path: '/todo/projects', label: 'Projects', blurb: 'The bigger jobs and their steps, plus one-off tasks. Anything not planned into a week waits here.' },
  { key: 'upkeep', path: '/todo/upkeep', label: 'Upkeep', blurb: 'Routines that repeat, like filters or cleaning each bathroom, and the things they look after.' },
] as const

type ViewKey = (typeof views)[number]['key']

export function TodoPage() {
  const household = useHousehold()
  const param = useParams().view
  const view = views.find((v) => v.key === param) ?? views[0]
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <header className="space-y-3">
        <h1 className="text-2xl font-semibold sm:text-3xl">To-do</h1>
        <nav aria-label="To-do views" className="grid grid-cols-3 rounded-lg border border-border bg-muted p-1 sm:max-w-md">
          {views.map((v) => (
            <Link key={v.key} to={v.path} replace aria-current={v.key === view.key ? 'page' : undefined}
              className={cn('flex min-h-11 items-center justify-center rounded-md text-sm font-medium text-muted-foreground',
                v.key === view.key && 'bg-card text-foreground shadow-sm')}>
              {v.label}
            </Link>
          ))}
        </nav>
        <p className="text-sm text-muted-foreground">{view.blurb}</p>
      </header>
      {household.isPending ? <Loading>Loading the household…</Loading>
        : household.error ? <ErrorMessage message={`The household could not be loaded. ${household.error.message}`} retry={() => void household.refetch()} />
          : household.data?.setup_step !== 4 ? (
            <p>Finish <Link className="font-medium text-primary underline" to="/settings">household setup</Link> first.</p>
          ) : <View view={view.key} household={household.data} />}
    </div>
  )
}

function View({ view, household }: { view: ViewKey; household: Household }) {
  if (view === 'projects') return <ProjectsBoard household={household} />
  if (view === 'upkeep') return <UpkeepBoard household={household} />
  return <WeekPlanner household={household} />
}
