import { useQuery } from '@tanstack/react-query'
import { apiGet, apiRpc } from '@/lib/api'
import type { Device, Household, Member } from '@shared/schema'

export type { Device, Household, Member, MemberDraft } from '@shared/schema'
export const householdKey = ['household'] as const
export const membersKey = (id: string) => ['members', id] as const
export const deviceKey = (id: string) => ['device', id] as const

export function useHousehold() {
  return useQuery({
    queryKey: householdKey,
    queryFn: () => apiGet<Household | null>('household'),
  })
}

export function useMembers(id: string) {
  return useQuery({
    queryKey: membersKey(id),
    queryFn: () => apiGet<Member[]>(`households/${encodeURIComponent(id)}/members`),
  })
}

let deviceId: string | undefined

export function getDeviceId() {
  if (deviceId) return deviceId
  try {
    const stored = window.localStorage.getItem('homehq-device')
    if (stored && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(stored)) {
      deviceId = stored
      return deviceId
    }
    deviceId = crypto.randomUUID()
    window.localStorage.setItem('homehq-device', deviceId)
  } catch {
    deviceId ??= crypto.randomUUID()
  }
  return deviceId
}

export function useDevice(id: string) {
  return useQuery({
    queryKey: deviceKey(id),
    queryFn: () => apiGet<Device | null>(
      `households/${encodeURIComponent(id)}/devices/${encodeURIComponent(getDeviceId())}`),
  })
}

export async function saveDevice(
  householdId: string,
  settings: Pick<Device, 'name' | 'profile_behavior' | 'default_member_id' | 'active_member_id'>,
) {
  await apiRpc('save_device', {
    p_household_id: householdId,
    p_id: getDeviceId(),
    p_name: settings.name,
    p_behavior: settings.profile_behavior,
    p_default_member_id: settings.default_member_id ?? null,
    p_active_member_id: settings.active_member_id ?? null,
  })
}

export function activeProfile(members: Member[], device?: Device | null) {
  const profiles = members.filter((member) => member.active && member.allow_profile_switch)
  return profiles.find((member) => member.id === device?.active_member_id)
    ?? profiles.find((member) => member.id === device?.default_member_id)
    ?? profiles.find((member) => member.member_type === 'adult')
    ?? profiles[0]
}

export async function saveMemberTabs(householdId: string, memberId: string, tabs: string[]) {
  await apiRpc('save_member_tabs', { p_household_id: householdId, p_member_id: memberId, p_tabs: tabs })
}

export async function saveMemberIdle(householdId: string, memberId: string, returnHome: boolean) {
  await apiRpc('save_member_idle', { p_household_id: householdId, p_member_id: memberId, p_return_home: returnHome })
}

/** The Cloudflare Access email this browser is signed in with. */
export function useSignedInEmail() {
  return useQuery({
    queryKey: ['me'],
    queryFn: async () => (await apiGet<{ email: string }>('me')).email,
    staleTime: Infinity,
  })
}
