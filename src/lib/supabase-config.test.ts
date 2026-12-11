import { describe, expect, it } from 'vitest'
import { readSupabaseConfig } from './supabase-config'

const localEnv = {
  VITE_SUPABASE_URL: 'http://127.0.0.1:54321/',
  VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test_fixture',
}

describe('readSupabaseConfig', () => {
  it('allows the frontend to run without a configured database', () => {
    expect(readSupabaseConfig({})).toBeNull()
  })

  it('normalizes the localhost origin', () => {
    expect(readSupabaseConfig(localEnv)).toEqual({
      url: 'http://127.0.0.1:54321',
      publishableKey: localEnv.VITE_SUPABASE_PUBLISHABLE_KEY,
    })
  })

  it.each([
    'http://[::]:54321',
    'http://192.168.1.4:54321',
    'https://example.test',
    'http://localhost.example.test:54321',
    'http://localhost:54321/rest/v1',
    'http://user:password@localhost:54321',
    'http://localhost:54321/?extra=1',
  ])('rejects an invalid API origin %s', (url) => {
    expect(() => readSupabaseConfig({ ...localEnv, VITE_SUPABASE_URL: url })).toThrow('VITE_SUPABASE_URL')
  })

  it.each(['', 'sb_secret_test_fixture', 'service-role-test-fixture'])('rejects an invalid browser key %s', (key) => {
    expect(() => readSupabaseConfig({ ...localEnv, VITE_SUPABASE_PUBLISHABLE_KEY: key })).toThrow(
      'VITE_SUPABASE_PUBLISHABLE_KEY',
    )
  })
})
