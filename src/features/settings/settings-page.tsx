import { useState, type ReactNode } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link, useParams } from 'react-router'
import { ErrorMessage, Loading } from '@/components/ui/async-state'
import { ThemeControl } from '@/app/theme/theme-control'
import { useTheme } from '@/app/theme/theme-preference'
import {
  activeProfile, membersKey, saveMemberIdle, useDevice, useHousehold, useMembers, useSignedInEmail,
  type Household, type Member,
} from '@/features/household/household'
import { HouseholdDetails } from '@/features/household/household-details'
import { HouseholdSetup } from '@/features/household/setup-page'
import { MembersForm } from '@/features/household/members-form'
import { DeviceSettings } from '@/features/household/device-settings'
import { LocationSettings } from '@/features/weather/location-settings'
import { TabBarSettings } from '@/features/navigation/tab-bar-settings'
import { pageFor, parseTabs } from '@shared/nav'
import { NotificationSettings } from '@/features/notifications/notification-settings'
import { pushStatusLabel, usePushStatus } from '@/features/notifications/push'

const sections = {
  profile: 'Profile',
  household: 'Household details',
  members: 'Members',
  weather: 'Weather location',
  device: 'This device',
  notifications: 'Notifications',
} as const
type Section = keyof typeof sections
const isSection = (value: string | undefined): value is Section => !!value && value in sections

/** /settings is a grouped list (like iOS Settings); each row opens /settings/<section>. */
export function SettingsPage() {
  const { section } = useParams()
  const household = useHousehold()
  if (household.isPending || household.error || !household.data || household.data.setup_step !== 4) return (
    <div className="space-y-8">
      {household.isPending ? <Loading>Loading settings…</Loading> : household.error
        ? <ErrorMessage message={`Settings could not be loaded. ${household.error.message}`} retry={() => void household.refetch()} />
        : <HouseholdSetup household={household.data} />}
      {/* Theme and sign out work even before setup, or when the household can't load. */}
      <section className="panel max-w-3xl space-y-4">
        <h2 className="text-xl font-semibold">This device</h2>
        <ThemeControl />
        <a className="secondary" href="/cdn-cgi/access/logout">Sign out</a>
      </section>
    </div>
  )
  if (section === undefined) return <SettingsHome household={household.data} />
  if (!isSection(section)) return (
    <SectionPage title="Not found"><p>That settings page doesn’t exist.</p></SectionPage>
  )
  return <SectionPage title={sections[section]}><SectionContent section={section} household={household.data} /></SectionPage>
}

function SectionContent({ section, household }: { section: Section; household: Household }) {
  switch (section) {
    case 'profile': return <ProfileSettings householdId={household.id} />
    case 'household': return <section className="panel"><HouseholdDetails household={household} /></section>
    case 'members': return <>
      <p className="text-sm text-muted-foreground">Everyone who can appear on events. Turn on profile switching for people who use HomeHQ themselves.</p>
      <MembersForm householdId={household.id} />
    </>
    case 'weather': return <LocationSettings household={household} />
    case 'device': return <>
      <p className="text-sm text-muted-foreground">These settings only apply to the phone, tablet or computer you’re using now.</p>
      <section className="panel space-y-4" aria-labelledby="appearance-heading">
        <h2 id="appearance-heading" className="text-xl font-semibold">Appearance</h2>
        <ThemeControl />
      </section>
      <DeviceSettings householdId={household.id} />
    </>
    case 'notifications': return <NotificationSettings householdId={household.id} />
  }
}

function SectionPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="space-y-1">
        <Link to="/settings" className="-ml-1 inline-flex min-h-11 items-center gap-1 px-1 text-sm font-medium text-primary">
          <svg aria-hidden="true" viewBox="0 0 12 12" className="size-3" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M7.5 3 4.5 6l3 3" /></svg>
          Settings
        </Link>
        <h1 className="text-2xl font-semibold sm:text-3xl">{title}</h1>
      </div>
      {children}
    </div>
  )
}

function SettingsHome({ household }: { household: Household }) {
  const members = useMembers(household.id)
  const device = useDevice(household.id)
  const email = useSignedInEmail()
  const theme = useTheme()
  const profile = members.data ? activeProfile(members.data, device.data) : undefined
  const memberCount = members.data?.filter(({ active }) => active).length
  const tabs = profile ? parseTabs(profile.tab_bar).map((key) => pageFor(key).label).join(', ') : undefined
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <h1 className="text-2xl font-semibold sm:text-3xl">Settings</h1>

      <Group title={profile ? `${profile.display_name}’s profile` : 'Profile'}
        note="Settings for the profile picked in the header. Switch profile there to change someone else’s.">
        <Row to="/settings/profile" label="Bottom tabs" value={tabs} />
        <Row to="/settings/profile" label="Return home when idle" value={profile ? (profile.return_home_when_idle ? 'On' : 'Off') : undefined} />
      </Group>

      <Group title="Household" note="Shared by everyone in the house.">
        <Row to="/settings/household" label="Name and time zone" value={household.name} />
        <Row to="/settings/members" label="Members" value={memberCount === undefined ? undefined : `${memberCount} ${memberCount === 1 ? 'person' : 'people'}`} />
        <Row to="/settings/weather" label="Weather location" value={household.location_name?.split(',')[0] ?? 'Not set'} />
      </Group>

      <Group title="This device" note="Only this phone, tablet or computer.">
        <Row to="/settings/device" label="Theme" value={{ system: 'Match device', light: 'Light', dark: 'Dark' }[theme]} />
        <Row to="/settings/device" label="Device name and default profile" value={device.data?.name} />
        <NotificationsRow />
      </Group>

      <Group title="Account">
        <li className="flex min-h-14 items-center gap-3 px-4 py-3">
          <span className="flex-1 font-medium">Signed in as</span>
          <span className="min-w-0 truncate text-sm text-muted-foreground">{email.data ?? (email.isPending ? '…' : 'Unknown')}</span>
        </li>
        <li><a href="/cdn-cgi/access/logout" className="flex min-h-14 items-center px-4 py-3 font-medium text-destructive hover:bg-muted">Sign out</a></li>
      </Group>

      <Group title="About">
        <Row to="/questionnaire" label="Feature questionnaire" value="Vote on planned features" />
        <li className="flex min-h-14 items-center gap-3 px-4 py-3">
          <span className="flex-1 font-medium">Version</span>
          <span className="min-w-0 truncate font-mono text-xs text-muted-foreground">{__HOMEHQ_BUILD__.slice(0, 12)}</span>
        </li>
      </Group>
    </div>
  )
}

function Group({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  const id = `settings-${title.toLowerCase().replace(/[^a-z]+/g, '-')}`
  return (
    <section aria-labelledby={id} className="space-y-1.5">
      <h2 id={id} className="px-1 text-sm font-semibold uppercase tracking-wide text-muted-foreground">{title}</h2>
      <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">{children}</ul>
      {note && <p className="px-1 text-xs text-muted-foreground">{note}</p>}
    </section>
  )
}

function Row({ to, label, value }: { to: string; label: string; value?: string }) {
  return (
    <li>
      <Link to={to} className="flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-muted">
        <span className="shrink-0 font-medium">{label}</span>
        <span className="min-w-0 flex-1 truncate text-right text-sm text-muted-foreground">{value}</span>
        <svg aria-hidden="true" viewBox="0 0 12 12" className="size-3 shrink-0 text-muted-foreground" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="m4.5 3 3 3-3 3" /></svg>
      </Link>
    </li>
  )
}

function NotificationsRow() {
  return <Row to="/settings/notifications" label="Notifications" value={pushStatusLabel[usePushStatus()]} />
}

function ProfileSettings({ householdId }: { householdId: string }) {
  const members = useMembers(householdId)
  const device = useDevice(householdId)
  if (members.isPending || device.isPending) return <Loading>Loading profile…</Loading>
  if (members.error || device.error) return <ErrorMessage message="Profile settings could not be loaded."
    retry={() => { void members.refetch(); void device.refetch() }} />
  const profile = activeProfile(members.data, device.data)
  if (!profile) return <p className="text-muted-foreground">
    Turn on profile switching for someone in <Link className="font-medium text-primary underline" to="/settings/members">Members</Link> to give them a profile.
  </p>
  return <>
    <p className="text-sm text-muted-foreground">
      Showing <span className="font-medium text-foreground">{profile.display_name}</span>’s settings. Switch profile in the header to change someone else’s.
    </p>
    <TabBarSettings householdId={householdId} />
    <IdleSetting key={profile.id} householdId={householdId} profile={profile} />
  </>
}

function IdleSetting({ householdId, profile }: { householdId: string; profile: Member }) {
  const queryClient = useQueryClient()
  // Shown right away; put back if the save fails.
  const [checked, setChecked] = useState(profile.return_home_when_idle)
  const save = useMutation({
    mutationFn: (on: boolean) => saveMemberIdle(householdId, profile.id, on),
    onError: (_error, on) => setChecked(!on),
    onSettled: () => queryClient.invalidateQueries({ queryKey: membersKey(householdId) }),
  })
  return (
    <section className="panel space-y-2" aria-labelledby="idle-heading">
      <h2 id="idle-heading" className="text-xl font-semibold">When idle</h2>
      <label className="check">
        <input type="checkbox" checked={checked} disabled={save.isPending} onChange={(event) => { setChecked(event.target.checked); save.mutate(event.target.checked) }} />
        Return to Home after five minutes without a tap
      </label>
      <p className="text-sm text-muted-foreground">
        Handy on a shared screen. Each device can also switch back to its default profile (see <Link className="font-medium text-primary underline" to="/settings/device">This device</Link>).
      </p>
      {save.error && <ErrorMessage message={save.error.message} />}
    </section>
  )
}
