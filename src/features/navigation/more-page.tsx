import { Link } from 'react-router'
import { useHousehold } from '@/features/household/household'
import { defaultTabs, pages, type PageKey } from '@shared/nav'
import { PageIcon } from './page-icon'
import { useTabBar } from './use-tab-bar'

/** Every page that isn't on this profile's bottom bar. */
export function MorePage() {
  const household = useHousehold()
  const id = household.data?.setup_step === 4 ? household.data.id : undefined
  return id ? <MoreList householdId={id} /> : <PageList tabs={defaultTabs} />
}

function MoreList({ householdId }: { householdId: string }) {
  return <PageList tabs={useTabBar(householdId)} />
}

function PageList({ tabs }: { tabs: PageKey[] }) {
  const rest = pages.filter(({ key }) => !tabs.includes(key))
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <h1 className="text-2xl font-semibold sm:text-3xl">More</h1>
      <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
        {rest.map(({ key, to, label, description }) => (
          <li key={key}>
            <Link to={to} className="flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-muted">
              <PageIcon name={key} className="size-6 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{label}</span>
                <span className="block text-sm text-muted-foreground">{description}</span>
              </span>
              <svg aria-hidden="true" viewBox="0 0 12 12" className="size-3 shrink-0 text-muted-foreground" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="m4.5 3 3 3-3 3" /></svg>
            </Link>
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted-foreground">
        Choose which pages sit on the tab bar in <Link className="font-medium text-primary underline" to="/settings/profile">Profile settings</Link>.
      </p>
    </div>
  )
}
