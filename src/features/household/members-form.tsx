import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { ErrorMessage, Loading } from '@/components/ui/async-state'
import { apiRpc } from '@/lib/api'
import { membersKey, useMembers, type MemberDraft } from './household'

function newMember(sortOrder: number): MemberDraft {
  return {
    id: crypto.randomUUID(), display_name: '', member_type: 'adult', display_color: '#14654c',
    show_on_dashboard: true, allow_profile_switch: true, return_home_when_idle: true, tab_bar: null, active: true, sort_order: sortOrder,
    enable_availability: false, enable_checkins: false, enable_emotions: false, enable_stickers: false,
    enable_rocking_chair: false, rocking_chair_minutes: null,
  }
}

export function MembersForm({ householdId, onSaved }: { householdId: string; onSaved?: () => void }) {
  const members = useMembers(householdId)
  if (members.isPending) return <Loading>Loading household members…</Loading>
  if (members.error) return <ErrorMessage message="Household members could not be loaded." retry={() => void members.refetch()} />
  return <MemberEditor householdId={householdId} members={members.data} onSaved={onSaved} />
}

const capabilities = [
  ['enable_availability', 'Availability', 'adult'],
  ['enable_checkins', 'Check-ins', 'adult'],
  ['enable_emotions', 'Feelings', 'child'],
  ['enable_stickers', 'Stickers', 'child'],
  ['enable_rocking_chair', 'Rocking Chair', 'child'],
] as const

function MemberEditor({ householdId, members, onSaved }: {
  householdId: string
  members: MemberDraft[]
  onSaved?: () => void
}) {
  const [drafts, setDrafts] = useState(members)
  const queryClient = useQueryClient()
  const save = useMutation({
    mutationFn: async () => {
      await apiRpc('save_household_members', { p_household_id: householdId, p_members: drafts })
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: membersKey(householdId) })
      onSaved?.()
    },
  })
  function change(id: string, updates: Partial<MemberDraft>) {
    setDrafts((current) => current.map((member) => member.id === id ? { ...member, ...updates } : member))
  }
  function changeType(member: MemberDraft, type: 'adult' | 'child') {
    const updates: Partial<MemberDraft> = { member_type: type }
    for (const [key, , allowedType] of capabilities) {
      if (type !== allowedType) updates[key] = false
    }
    if (type === 'adult') updates.rocking_chair_minutes = null
    change(member.id, updates)
  }

  return (
    <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); save.mutate() }}>
      {drafts.map((member, index) => (
        <fieldset key={member.id} className="panel grid gap-4">
          <legend className="px-1 font-semibold">{member.display_name || `Member ${index + 1}`}</legend>
          {member.active ? <>
            <div className="grid gap-3 sm:grid-cols-[2fr_1fr_auto]">
              <label className="field">Name
                <input className="control" required maxLength={80} value={member.display_name}
                  onChange={(event) => change(member.id, { display_name: event.target.value })} />
              </label>
              <label className="field">Type
                <select className="control" value={member.member_type}
                  onChange={(event) => changeType(member, event.target.value === 'adult' ? 'adult' : 'child')}>
                  <option value="adult">Adult</option><option value="child">Child</option>
                </select>
              </label>
              <label className="field">Color
                <input className="control w-20" type="color" value={member.display_color}
                  onChange={(event) => change(member.id, { display_color: event.target.value })} />
              </label>
            </div>
            <div className="flex flex-wrap gap-x-5">
              <label className="check"><input type="checkbox" checked={member.show_on_dashboard}
                onChange={(event) => change(member.id, { show_on_dashboard: event.target.checked })} /> Show on dashboard</label>
              <label className="check"><input type="checkbox" checked={member.allow_profile_switch}
                onChange={(event) => change(member.id, { allow_profile_switch: event.target.checked })} /> Allow profile switching</label>
              {member.allow_profile_switch && <label className="check"><input type="checkbox" checked={member.return_home_when_idle}
                onChange={(event) => change(member.id, { return_home_when_idle: event.target.checked })} /> Return home after five minutes idle</label>}
            </div>
            <details>
              <summary className="cursor-pointer text-sm font-medium">Capabilities</summary>
              <div className="flex flex-wrap gap-x-5 pt-2">
                {capabilities.filter(([, , type]) => type === member.member_type).map(([key, label]) => (
                  <label className="check" key={key}><input type="checkbox" checked={member[key]} onChange={(event) => {
                    const checked = event.target.checked
                    change(member.id, key === 'enable_rocking_chair'
                      ? { [key]: checked, rocking_chair_minutes: checked ? member.rocking_chair_minutes ?? 5 : null }
                      : { [key]: checked })
                  }} />{label}</label>
                ))}
              </div>
              {member.enable_rocking_chair && <label className="field mt-2">Rocking Chair minutes
                <input className="control max-w-32" type="number" min="1" max="60" required
                  value={member.rocking_chair_minutes ?? ''} onChange={(event) => change(member.id, {
                    rocking_chair_minutes: event.target.value === '' ? null : Number(event.target.value),
                  })} />
              </label>}
            </details>
            <button className="secondary justify-self-start" type="button" onClick={() => {
              if (members.some((existing) => existing.id === member.id)) change(member.id, { active: false })
              else setDrafts((current) => current.filter(({ id }) => id !== member.id))
            }}>Remove from active members</button>
          </> : <button className="secondary justify-self-start" type="button" onClick={() => change(member.id, { active: true })}>Reactivate</button>}
        </fieldset>
      ))}
      {save.error && <ErrorMessage message={save.error.message} />}
      <div className="flex flex-wrap gap-3">
        <button className="secondary" type="button"
          onClick={() => setDrafts((current) => [...current, newMember(Math.max(-1, ...current.map(({ sort_order }) => sort_order)) + 1)])}>
          Add member
        </button>
        <Button disabled={save.isPending}>{save.isPending ? 'Saving…' : onSaved ? 'Save and continue' : 'Save members'}</Button>
      </div>
    </form>
  )
}
