import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { ErrorMessage, Loading } from '@/components/ui/async-state'
import { activeProfile, membersKey, saveMemberTabs, useDevice, useMembers, type Member } from '@/features/household/household'
import { pageFor, pages, parseTabs, tabCount, type PageKey } from '@shared/nav'

/** Lets the active profile pick the four pages on the phone's bottom bar. */
export function TabBarSettings({ householdId }: { householdId: string }) {
  const members = useMembers(householdId)
  const device = useDevice(householdId)
  if (members.isPending || device.isPending) return <Loading>Loading tab settings…</Loading>
  if (members.error || device.error) return <ErrorMessage message="Tab settings could not be loaded."
    retry={() => { void members.refetch(); void device.refetch() }} />
  const profile = activeProfile(members.data, device.data)
  return (
    <section className="panel space-y-4" aria-labelledby="tab-bar-heading">
      <h2 id="tab-bar-heading" className="text-xl font-semibold">Bottom tabs</h2>
      {profile
        ? <TabBarForm key={profile.id} householdId={householdId} profile={profile} />
        : <p className="text-sm text-muted-foreground">Turn on profile switching for a member to choose their tabs.</p>}
    </section>
  )
}

function TabBarForm({ householdId, profile }: { householdId: string; profile: Member }) {
  const [tabs, setTabs] = useState<PageKey[]>(() => parseTabs(profile.tab_bar))
  const queryClient = useQueryClient()
  const save = useMutation({
    mutationFn: () => saveMemberTabs(householdId, profile.id, tabs),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: membersKey(householdId) }),
  })
  const saved = parseTabs(profile.tab_bar)
  const changed = tabs.some((key, index) => key !== saved[index])

  function choose(slot: number, key: PageKey) {
    setTabs((current) => {
      const next = [...current]
      // Picking a page that is already on the bar swaps the two slots, so there are never duplicates.
      const existing = next.indexOf(key)
      if (existing >= 0) next[existing] = next[slot]
      next[slot] = key
      return next
    })
  }

  const more = pages.filter(({ key }) => !tabs.includes(key))
  return (
    <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); save.mutate() }}>
      <p className="text-sm text-muted-foreground">
        {profile.display_name}’s phone tab bar shows these {tabCount} pages, left to right, plus More. Change profile in the header to set someone else’s.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {tabs.map((key, slot) => (
          <label key={slot} className="field">Tab {slot + 1}
            <select className="control" value={key} onChange={(event) => choose(slot, event.target.value as PageKey)}>
              {pages.map((page) => <option key={page.key} value={page.key}>{page.label}</option>)}
            </select>
          </label>
        ))}
      </div>
      <p className="text-sm text-muted-foreground">Under More: {more.map(({ key }) => pageFor(key).label).join(', ')}.</p>
      {save.error && <ErrorMessage message={save.error.message} />}
      {save.isSuccess && !changed && <p role="status" className="text-sm text-muted-foreground">Tabs saved.</p>}
      <Button disabled={save.isPending || !changed}>{save.isPending ? 'Saving…' : 'Save tabs'}</Button>
    </form>
  )
}
