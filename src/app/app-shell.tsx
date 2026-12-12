import { Link, NavLink, Outlet } from 'react-router'
import { useSyncExternalStore, type ReactNode } from 'react'
import { useHousehold } from '@/features/household/household'
import { ProfileControl } from '@/features/household/profile-control'
import { ThemeApplier } from './theme/theme-control'
import { HeaderClock } from './header-clock'
import { HeaderWeather } from './header-weather'
import { AppUpdater } from './app-update'

// Simple line icons (24px grid) so the phone tab bar needs no icon package.
const icons: Record<string, ReactNode> = {
  home: <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" />,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></>,
  weather: <><circle cx="8" cy="8" r="3" /><path d="M8 1.5V3M2.5 8H1M3.4 3.4l1 1M12.6 3.4l-1 1" /><path d="M7 20h10a4 4 0 0 0 .4-8 5.5 5.5 0 0 0-10.4 1.5A3.3 3.3 0 0 0 7 20z" /></>,
  tasks: <><rect x="3" y="4" width="18" height="17" rx="2" /><path d="M7 9.5l1.5 1.5L11 8.5M7 15.5l1.5 1.5L11 14.5M14 10h3M14 16h3" /></>,
  projects: <><rect x="5" y="4" width="14" height="17" rx="2" /><path d="M9 4V3h6v1M9 10l1.5 1.5L13 9M9 16h6" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></>,
}

const sections = [
  { to: '/', label: 'Home', icon: 'home', end: true },
  { to: '/calendar', label: 'Calendar', icon: 'calendar', end: false },
  { to: '/tasks', label: 'Tasks', icon: 'tasks', end: false },
  { to: '/weather', label: 'Weather', icon: 'weather', end: false },
  { to: '/projects', label: 'Projects', icon: 'projects', end: false },
  { to: '/settings', label: 'Settings', icon: 'settings', end: false },
]

const wideQuery = '(min-width: 40rem)'
function subscribeWide(onChange: () => void) {
  const media = window.matchMedia(wideQuery)
  media.addEventListener('change', onChange)
  return () => media.removeEventListener('change', onChange)
}
/** True at Tailwind's `sm` breakpoint and up. One profile switcher is mounted at a time so its idle timer never runs twice. */
function useWide() {
  return useSyncExternalStore(subscribeWide, () => window.matchMedia(wideQuery).matches, () => true)
}

export function AppShell() {
  const household = useHousehold()
  const wide = useWide()
  const ready = household.data?.setup_step === 4
  const houseName = household.data?.name || 'HomeHQ'
  const location = household.data?.location_name?.split(',')[0]
  return (
    <div className="min-h-dvh">
      <ThemeApplier />
      <AppUpdater />
      <a
        className="sr-only rounded-md bg-background px-4 py-3 text-foreground focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-30"
        href="#main-content"
      >
        Skip to content
      </a>
      <header className="sticky top-0 z-20 border-b border-border bg-card/95 pt-[env(safe-area-inset-top)] text-card-foreground backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 py-1.5 pr-[max(1rem,env(safe-area-inset-right))] pl-[max(1rem,env(safe-area-inset-left))] sm:gap-4 sm:px-8 sm:py-3">
          <div className="flex min-w-0 items-center gap-2">
            <Link to="/" className="inline-flex min-h-11 shrink-0 items-center gap-2 text-xl font-semibold tracking-tight">
              <img src="/favicon.svg" alt="" width={32} height={32} className="size-9 rounded-lg sm:size-8" />
              <span className="sr-only sm:not-sr-only">{houseName}</span>
              <span className="sr-only"> home</span>
            </Link>
            {!wide && <div className="min-w-0">
              <Link to="/" tabIndex={-1} aria-hidden="true" className="block truncate text-base leading-tight font-semibold tracking-tight">{houseName}</Link>
              <div className="flex min-w-0 items-center gap-1 text-xs leading-tight text-muted-foreground">
                {/* Small phones (iPhone SE) only have room for the profile next to the weather and clock. */}
                {location && <span className={`truncate ${ready ? 'hidden min-[380px]:inline' : ''}`}>{location}</span>}
                {location && ready && <span aria-hidden="true" className="hidden min-[380px]:inline">·</span>}
                {ready && <ProfileControl householdId={household.data!.id} compact />}
              </div>
            </div>}
          </div>
          <nav aria-label="Main" className="hidden items-center gap-5 sm:flex">
            {sections.slice(1).map(({ to, label }) => (
              <NavLink key={to} className="inline-flex min-h-11 items-center text-sm hover:underline aria-current:font-semibold aria-current:underline" to={to}>{label}</NavLink>
            ))}
          </nav>
          {wide ? <div>{ready && <ProfileControl householdId={household.data!.id} />}</div>
            : <div className="flex shrink-0 items-center gap-0.5 min-[380px]:gap-1.5">
              {ready && <HeaderWeather householdId={household.data!.id} timeZone={household.data!.time_zone} />}
              <HeaderClock timeZone={household.data?.time_zone} className="text-right" />
            </div>}
        </div>
      </header>
      <main id="main-content" tabIndex={-1}
        className="mx-auto max-w-5xl pt-5 pr-[max(1rem,env(safe-area-inset-right))] pb-[calc(5.5rem+env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] sm:px-8 sm:py-12">
        <Outlet />
      </main>
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-card/95 pb-[env(safe-area-inset-bottom)] text-card-foreground backdrop-blur sm:hidden">
        <ul className="mx-auto grid max-w-md grid-cols-6">
          {sections.map(({ to, label, icon, end }) => (
            <li key={to}>
              <NavLink to={to} end={end}
                className="flex min-h-14 flex-col items-center justify-center gap-0.5 text-[0.6875rem] text-muted-foreground aria-current:font-semibold aria-current:text-primary">
                <svg aria-hidden="true" viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  {icons[icon]}
                </svg>
                {label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  )
}
