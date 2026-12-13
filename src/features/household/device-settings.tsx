import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { ErrorMessage, Loading } from '@/components/ui/async-state'
import { activeProfile, deviceKey, saveDevice, useDevice, useMembers, type Device, type Member } from './household'

export function DeviceSettings({ householdId }: { householdId: string }) {
  const device = useDevice(householdId)
  const members = useMembers(householdId)
  if (device.isPending || members.isPending) return <Loading>Loading device settings…</Loading>
  if (device.error || members.error) return <ErrorMessage message="Device settings could not be loaded."
    retry={() => { void device.refetch(); void members.refetch() }} />
  return <DeviceSettingsForm householdId={householdId} device={device.data} members={members.data} />
}

function DeviceSettingsForm({ householdId, device, members }: { householdId: string; device: Device | null; members: Member[] }) {
  const [name, setName] = useState(device?.name ?? 'This device')
  const [behavior, setBehavior] = useState(device?.profile_behavior ?? 'remember_last')
  const profiles = members.filter(({ active, allow_profile_switch }) => active && allow_profile_switch)
  const savedDefault = profiles.find(({ id }) => id === device?.default_member_id)?.id
  const [defaultMember, setDefaultMember] = useState(savedDefault ?? '')
  const queryClient = useQueryClient()
  const save = useMutation({
    mutationFn: () => saveDevice(householdId, {
      name, profile_behavior: behavior, default_member_id: defaultMember || null,
      active_member_id: activeProfile(members, device)?.id ?? null,
    }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: deviceKey(householdId) }),
  })

  return (
    <form className="panel space-y-4" onSubmit={(event) => { event.preventDefault(); save.mutate() }}>
      <h2 className="text-xl font-semibold">Device and profiles</h2>
      <label className="field">Device name
        <input className="control" required maxLength={80} value={name} onChange={(event) => setName(event.target.value)} />
      </label>
      <label className="field">Default profile
        <select className="control" value={defaultMember} onChange={(event) => setDefaultMember(event.target.value)}>
          <option value="">First available profile</option>
          {profiles.map((profile) => <option key={profile.id} value={profile.id}>{profile.display_name}</option>)}
        </select>
      </label>
      <label className="field">Profile after five minutes idle
        <span className="text-sm font-normal text-muted-foreground">Only for profiles set to return home when idle (see Profile settings).</span>
        <select className="control" value={behavior} onChange={(event) => setBehavior(event.target.value)}>
          <option value="remember_last">Keep the active profile</option>
          <option value="return_to_default">Return to the default profile</option>
        </select>
      </label>
      {save.error && <ErrorMessage message={save.error.message} />}
      {save.isSuccess && <p role="status" className="text-sm text-muted-foreground">Device settings saved.</p>}
      <Button disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save device settings'}</Button>
    </form>
  )
}
