import { Link, NavLink, Outlet } from 'react-router'
import { useSyncExternalStore } from 'react'
import { useHousehold } from '@/features/household/household'
import { ProfileControl } from '@/features/household/profile-control'
import { ThemeApplier } from './theme/theme-control'
import { HeaderClock } from './header-clock'
import { HeaderWeather } from './header-weather'
import { AppUpdater } from './app-update'
import { PhoneTabBar } from '@/features/navigation/phone-tab-bar'

// Desktop header links. Phones use the bottom tab bar each profile picks instead.
const desktopLinks = [
  { to: '/calendar', label: 'Calendar' },
  { to: '/tasks', label: 'Tasks' },
  { to: '/weather', label: 'Weather' },
  { to: '/projects', label: 'Projects' },
  { to: '/settings', label: 'Settings' },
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
            {desktopLinks.map(({ to, label }) => (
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
      {!wide && <PhoneTabBar householdId={ready ? household.data!.id : undefined} />}
    </div>
  )
}
