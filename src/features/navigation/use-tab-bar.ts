import { activeProfile, useDevice, useMembers } from '@/features/household/household'
import { parseTabs } from '@shared/nav'

/** The active profile's bottom tabs; the default until profiles load. */
export function useTabBar(householdId: string) {
  const members = useMembers(householdId)
  const device = useDevice(householdId)
  return parseTabs(activeProfile(members.data ?? [], device.data)?.tab_bar)
}
