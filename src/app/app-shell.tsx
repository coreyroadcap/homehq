import { Link, NavLink, Outlet } from 'react-router'
import { useHousehold } from '@/features/household/household'
import { ProfileControl } from '@/features/household/profile-control'
import { ThemeControl } from './theme/theme-control'

export function AppShell() {
  const household = useHousehold()
  return (
    <div className="min-h-dvh">
      <a
        className="sr-only rounded-md bg-background px-4 py-3 text-foreground focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-10"
        href="#main-content"
      >
        Skip to content
      </a>
      <header className="border-b border-border bg-card text-card-foreground">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3 sm:px-8">
          <nav aria-label="Main" className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <Link to="/" className="inline-flex min-h-11 items-center text-xl font-semibold tracking-tight">
              HomeHQ<span className="sr-only"> home</span>
            </Link>
            <NavLink className="inline-flex min-h-11 items-center text-sm hover:underline aria-current:font-semibold" to="/calendar">Calendar</NavLink>
            <NavLink className="inline-flex min-h-11 items-center text-sm hover:underline aria-current:font-semibold" to="/weather">Weather</NavLink>
            <NavLink className="inline-flex min-h-11 items-center text-sm hover:underline aria-current:font-semibold" to="/settings">Settings</NavLink>
          </nav>
          <div className="flex flex-wrap items-center gap-3">
            {household.data?.setup_step === 4 && <ProfileControl householdId={household.data.id} />}
            <ThemeControl timeZone={household.data?.time_zone} />
            <a className="secondary" href="/cdn-cgi/access/logout">Sign out</a>
          </div>
        </div>
      </header>
      <main id="main-content" tabIndex={-1} className="mx-auto max-w-5xl px-4 py-10 sm:px-8 sm:py-16">
        <Outlet />
      </main>
    </div>
  )
}
