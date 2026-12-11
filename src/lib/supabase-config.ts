interface SupabaseEnvironment {
  VITE_SUPABASE_URL?: string
  VITE_SUPABASE_PUBLISHABLE_KEY?: string
}

export function readSupabaseConfig(env: SupabaseEnvironment) {
  const rawUrl = env.VITE_SUPABASE_URL?.trim()
  const publishableKey = env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()

  if (!rawUrl && !publishableKey) {
    return null
  }

  const invalidOrigin = 'Set VITE_SUPABASE_URL to the local Supabase HTTP origin.'
  let url: URL
  try {
    url = new URL(rawUrl ?? '')
  } catch {
    throw new Error(invalidOrigin)
  }

  if (
    url.protocol !== 'http:' ||
    !['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname) ||
    url.username || url.password || url.pathname !== '/' || url.search || url.hash
  ) {
    throw new Error(invalidOrigin)
  }

  if (!publishableKey || !/^sb_publishable_[A-Za-z0-9_-]+$/.test(publishableKey)) {
    throw new Error('Set VITE_SUPABASE_PUBLISHABLE_KEY to the local Supabase publishable key.')
  }

  return { url: url.origin, publishableKey }
}
