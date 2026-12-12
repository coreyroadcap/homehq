import { useEffect, useEffectEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import { activeProfile, deviceKey, saveDevice, useDevice, useMembers } from './household'

export const idleTimeout = 5 * 60_000

/** Profile switcher plus idle return-home. `compact` renders the switcher as small inline text for the phone header. */
export function ProfileControl({ householdId, compact = false }: { householdId: string; compact?: boolean }) {
  const members = useMembers(householdId)
  const device = useDevice(householdId)
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const profiles = members.data?.filter(({ active, allow_profile_switch }) => active && allow_profile_switch) ?? []
  const currentProfile = activeProfile(members.data ?? [], device.data)
  const savedDefault = profiles.find(({ id }) => id === device.data?.default_member_id)?.id ?? null
  const switchProfile = useMutation({
    mutationFn: (id: string | null) => saveDevice(householdId, {
      name: device.data?.name ?? 'This device',
      profile_behavior: device.data?.profile_behavior ?? 'remember_last',
      default_member_id: savedDefault,
      active_member_id: id,
    }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: deviceKey(householdId) }),
  })
  const returnHome = useEffectEvent(() => {
    // Each profile chooses whether five idle minutes send this device back home.
    if (currentProfile && !currentProfile.return_home_when_idle) return
    void navigate('/', { replace: true })
    if (device.data?.profile_behavior === 'return_to_default' && device.data.active_member_id !== savedDefault) {
      switchProfile.mutate(savedDefault)
    }
  })

  useEffect(() => {
    let timer: number
    function resetIdle() {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => returnHome(), idleTimeout)
    }
    const events = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'] as const
    for (const event of events) window.addEventListener(event, resetIdle, { passive: true })
    resetIdle()
    return () => {
      window.clearTimeout(timer)
      for (const event of events) window.removeEventListener(event, resetIdle)
    }
  }, [])

  if (members.error || device.error) return <p role="alert" className={compact ? 'text-xs' : 'text-sm'}>Profiles unavailable</p>
  if (!currentProfile || device.isPending || members.isPending) return null
  if (compact) return (
    <label className="relative inline-flex min-w-0 items-center">
      <span className="sr-only">Profile</span>
      <select className="-my-1.5 max-w-32 min-w-0 appearance-none truncate bg-transparent py-1.5 pr-4 text-xs text-muted-foreground"
        value={currentProfile.id} disabled={switchProfile.isPending} onChange={(change) => switchProfile.mutate(change.target.value)}>
        {profiles.map(({ id, display_name }) => <option key={id} value={id}>{display_name}</option>)}
      </select>
      <svg aria-hidden="true" viewBox="0 0 12 12" className="pointer-events-none absolute right-0 size-3 text-muted-foreground" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="m3 4.5 3 3 3-3" /></svg>
      {switchProfile.error && <span role="alert" className="sr-only">Could not save the active profile.</span>}
    </label>
  )
  return (
    <div>
      <label className="flex items-center gap-2 text-sm"><span className="sr-only sm:not-sr-only">Profile</span>
        <select className="control max-w-36 min-w-0" value={currentProfile.id} disabled={switchProfile.isPending}
          onChange={(change) => switchProfile.mutate(change.target.value)}>
          {profiles.map(({ id, display_name }) => <option key={id} value={id}>{display_name}</option>)}
        </select>
      </label>
      {switchProfile.error && <p role="alert" className="text-sm">Could not save the active profile.</p>}
    </div>
  )
}
