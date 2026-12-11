// Verifies the Cloudflare Access token on every API request, so household data stays private
// even if someone reaches the Worker by a route that Access does not cover.
import { createRemoteJWKSet, jwtVerify } from 'jose'

export interface AccessEnv {
  /** Your Zero Trust team domain, such as "example.cloudflareaccess.com". */
  ACCESS_TEAM_DOMAIN?: string
  /** The Application Audience (AUD) tag of the HomeHQ Access application. */
  ACCESS_AUD?: string
  /** Optional comma-separated list of email addresses allowed in, checked after Access. */
  ALLOWED_EMAILS?: string
  /** Local development only. Set in .dev.vars, never in wrangler.jsonc. */
  HOMEHQ_DEV_NO_ACCESS?: string
}

const keySets = new Map<string, ReturnType<typeof createRemoteJWKSet>>()

function cookie(request: Request, name: string) {
  for (const part of request.headers.get('Cookie')?.split(';') ?? []) {
    const [key, ...value] = part.trim().split('=')
    if (key === name) return value.join('=')
  }
  return null
}

function isLocal(url: URL) {
  return ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
}

export type AccessResult = { email: string } | { refused: string }

interface AccessContext {
  access?: { aud?: string; getIdentity?: () => Promise<{ email?: string } | undefined> }
}

function allowedEmail(email: string, env: AccessEnv): AccessResult {
  const normalized = email.toLowerCase()
  const allowed = env.ALLOWED_EMAILS?.split(',').map((value) => value.trim().toLowerCase()).filter(Boolean)
  if (allowed?.length && !allowed.includes(normalized)) return { refused: 'email is not in ALLOWED_EMAILS' }
  return { email: normalized }
}

/** Decodes a token's claims without trusting them, to explain a refusal. Never used to grant access. */
export function describeToken(token: string | null) {
  if (!token) return null
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    const claims = JSON.parse(atob(part.padEnd(Math.ceil(part.length / 4) * 4, '='))) as Record<string, unknown>
    return { iss: claims.iss, aud: claims.aud, hasEmail: typeof claims.email === 'string', exp: claims.exp }
  } catch {
    return { unreadable: true }
  }
}

export function accessToken(request: Request) {
  return {
    header: request.headers.get('Cf-Access-Jwt-Assertion'),
    cookie: cookie(request, 'CF_Authorization'),
  }
}

/** Returns the signed-in email, or the reason the request must be refused. */
export async function verifyAccess(request: Request, env: AccessEnv, ctx?: AccessContext): Promise<AccessResult> {
  if (env.HOMEHQ_DEV_NO_ACCESS === '1' && isLocal(new URL(request.url))) return { email: 'local-development' }

  const team = env.ACCESS_TEAM_DOMAIN?.trim().replace(/^https:\/\//, '').replace(/\/$/, '')
  const audience = env.ACCESS_AUD?.trim()
  if (!team || !audience) return { refused: 'ACCESS_TEAM_DOMAIN or ACCESS_AUD is not set' }

  // Identity that Cloudflare has already verified for this Worker, when the platform provides it.
  if (ctx?.access?.aud === audience && ctx.access.getIdentity) {
    try {
      const identity = await ctx.access.getIdentity()
      if (identity?.email) return allowedEmail(identity.email, env)
    } catch {
      // Fall back to verifying the token below.
    }
  }

  const { header, cookie: cookieToken } = accessToken(request)
  const tokens = [header, cookieToken].filter((value): value is string => Boolean(value))
  if (!tokens.length) return { refused: 'no Access token on the request' }

  const issuer = `https://${team}`
  let keys = keySets.get(issuer)
  if (!keys) {
    keys = createRemoteJWKSet(new URL(`${issuer}/cdn-cgi/access/certs`))
    keySets.set(issuer, keys)
  }
  let reason = 'token did not verify'
  for (const token of tokens) {
    try {
      const { payload } = await jwtVerify(token, keys, { issuer, audience })
      if (typeof payload.email !== 'string') {
        reason = 'the token has no email'
        continue
      }
      return allowedEmail(payload.email, env)
    } catch (error) {
      reason = `token did not verify: ${error instanceof Error ? error.message : String(error)}`
    }
  }
  return { refused: reason }
}
