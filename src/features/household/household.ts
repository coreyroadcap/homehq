import { useQuery } from '@tanstack/react-query'
import { getSupabaseClient } from '@/lib/supabase'
import type { Tables } from '@/types/database.generated'

export type Household = Tables<'households'>
export type Member = Tables<'household_members'>
export type Device = Tables<'devices'>
export type MemberDraft = Omit<Member, 'household_id'>

export const hasDatabaseConfig = Boolean(import.meta.env.VITE_SUPABASE_URL || import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY)
export const householdKey = ['household'] as const
export const membersKey = (id: string) => ['members', id] as const
export const deviceKey = (id: string) => ['device', id] as const

export function useHousehold() {
  return useQuery({
    queryKey: householdKey,
    enabled: hasDatabaseConfig,
    queryFn: async () => {
      const supabase = await getSupabaseClient()
      const { data, error } = await supabase.from('households')
        .select().order('created_at').order('id').limit(1).maybeSingle()
      if (error) throw new Error(error.message)
      return data
    },
  })
}

export function useMembers(id: string) {
  return useQuery({
    queryKey: membersKey(id),
    queryFn: async () => {
      const supabase = await getSupabaseClient()
      const { data, error } = await supabase.from('household_members')
        .select().eq('household_id', id).order('sort_order').order('id')
      if (error) throw new Error(error.message)
      return data
    },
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
    queryFn: async () => {
      const supabase = await getSupabaseClient()
      const { data, error } = await supabase.from('devices').select()
        .eq('household_id', id).eq('id', getDeviceId()).maybeSingle()
      if (error) throw new Error(error.message)
      return data
    },
  })
}

export async function saveDevice(
  householdId: string,
  settings: Pick<Device, 'name' | 'profile_behavior' | 'default_member_id' | 'active_member_id'>,
) {
  const supabase = await getSupabaseClient()
  const { error } = await supabase.rpc('save_device', {
    p_household_id: householdId,
    p_id: getDeviceId(),
    p_name: settings.name,
    p_behavior: settings.profile_behavior,
    p_default_member_id: settings.default_member_id ?? undefined,
    p_active_member_id: settings.active_member_id ?? undefined,
  })
  if (error) throw new Error(error.message)
}

export function activeProfile(members: Member[], device?: Device | null) {
  const profiles = members.filter((member) => member.active && member.allow_profile_switch)
  return profiles.find((member) => member.id === device?.active_member_id)
    ?? profiles.find((member) => member.id === device?.default_member_id)
    ?? profiles.find((member) => member.member_type === 'adult')
    ?? profiles[0]
}
