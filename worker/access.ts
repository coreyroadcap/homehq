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

/** Returns the signed-in email, or null when the request must be refused. */
export async function verifyAccess(request: Request, env: AccessEnv): Promise<string | null> {
  if (env.HOMEHQ_DEV_NO_ACCESS === '1' && isLocal(new URL(request.url))) return 'local-development'

  const team = env.ACCESS_TEAM_DOMAIN?.trim().replace(/^https:\/\//, '').replace(/\/$/, '')
  const audience = env.ACCESS_AUD?.trim()
  const token = request.headers.get('Cf-Access-Jwt-Assertion') ?? cookie(request, 'CF_Authorization')
  if (!team || !audience) {
    console.warn('Access check refused: ACCESS_TEAM_DOMAIN or ACCESS_AUD is not set.')
    return null
  }
  if (!token) {
    console.warn('Access check refused: no Access token on the request.')
    return null
  }

  const issuer = `https://${team}`
  let keys = keySets.get(issuer)
  if (!keys) {
    keys = createRemoteJWKSet(new URL(`${issuer}/cdn-cgi/access/certs`))
    keySets.set(issuer, keys)
  }
  try {
    const { payload } = await jwtVerify(token, keys, { issuer, audience })
    const email = typeof payload.email === 'string' ? payload.email.toLowerCase() : null
    if (!email) {
      console.warn('Access check refused: the token has no email.')
      return null
    }
    const allowed = env.ALLOWED_EMAILS?.split(',').map((value) => value.trim().toLowerCase()).filter(Boolean)
    if (allowed?.length && !allowed.includes(email)) {
      console.warn('Access check refused: email is not in ALLOWED_EMAILS.')
      return null
    }
    return email
  } catch (error) {
    console.warn('Access check refused: token did not verify.', error instanceof Error ? error.message : error)
    return null
  }
}
