import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.generated'
import { readSupabaseConfig } from './supabase-config'

let client: Promise<SupabaseClient<Database>> | undefined

export async function getSupabaseClient() {
  if (client) return client

  const config = readSupabaseConfig(import.meta.env)
  if (!config) {
    throw new Error('Set up the local Supabase connection in .env.local.')
  }

  client = import('@supabase/supabase-js').then(({ createClient }) => createClient<Database>(config.url, config.publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })).catch((error: unknown) => {
    client = undefined
    throw error
  })
  return client
}
