import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'

const types = execFileSync('npm', ['run', '--silent', 'db:cli', '--', 'gen', 'types', '--lang', 'typescript', '--schema', 'public'], {
  encoding: 'utf8',
})

if (!types.includes('export type Database')) {
  throw new Error('Supabase did not return TypeScript database types.')
}

const target = new URL('../src/types/', import.meta.url)
mkdirSync(target, { recursive: true })
writeFileSync(new URL('database.generated.ts', target), types.trim().replace(/[ \t]+$/gm, '') + '\n')
