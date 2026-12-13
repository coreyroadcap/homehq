import { Link, NavLink, useLocation } from 'react-router'
import { defaultTabs, pageFor, type PageKey } from '@shared/nav'
import { PageIcon } from './page-icon'
import { useTabBar } from './use-tab-bar'

const tabClass = 'flex min-h-14 flex-col items-center justify-center gap-0.5 text-[0.6875rem] text-muted-foreground aria-current:font-semibold aria-current:text-primary'

/** Phone bottom bar: the active profile's four tabs plus More. Before setup there are no profiles, so it shows the default. */
export function PhoneTabBar({ householdId }: { householdId?: string }) {
  return householdId ? <ProfileTabBar householdId={householdId} /> : <TabBar tabs={defaultTabs} />
}

function ProfileTabBar({ householdId }: { householdId: string }) {
  return <TabBar tabs={useTabBar(householdId)} />
}

function TabBar({ tabs }: { tabs: PageKey[] }) {
  const { pathname } = useLocation()
  const pagesOnBar = tabs.map(pageFor)
  // More stays highlighted on any page that isn't on this person's bar.
  const onBar = pagesOnBar.some(({ to }) => to === '/' ? pathname === '/' : pathname === to || pathname.startsWith(`${to}/`))
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-card/95 pb-[env(safe-area-inset-bottom)] text-card-foreground backdrop-blur sm:hidden">
      <ul className="mx-auto grid max-w-md grid-cols-5">
        {pagesOnBar.map(({ key, to, label }) => (
          <li key={key}>
            <NavLink to={to} end={to === '/'} className={tabClass}>
              <PageIcon name={key} />
              {label}
            </NavLink>
          </li>
        ))}
        <li>
          <Link to="/more" className={tabClass} aria-current={onBar ? undefined : 'page'}>
            <PageIcon name="more" />
            More
          </Link>
        </li>
      </ul>
    </nav>
  )
}
