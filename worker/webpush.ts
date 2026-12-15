// Web Push without extra services: VAPID sign-in (RFC 8292) and payload encryption (RFC 8291, aes128gcm),
// using only Web Crypto and jose. Works with Apple's push service for Home Screen apps and with other browsers.
import { importJWK, SignJWT, type JWK } from 'jose'

export interface VapidKeys {
  /** Uncompressed P-256 public key, base64url. The browser needs it to subscribe. */
  publicKey: string
  privateJwk: JWK
  /** Contact for the push service: an https URL or mailto: address. */
  subject: string
}

export interface PushTarget {
  endpoint: string
  /** The browser's P-256 public key, base64url. */
  p256dh: string
  /** The browser's 16-byte auth secret, base64url. */
  auth: string
}

export interface PushOptions {
  /** Seconds the push service keeps trying a phone that is off or out of signal. */
  ttl: number
  urgency?: 'very-low' | 'low' | 'normal' | 'high'
  /** A later push with the same topic replaces one not yet delivered. Up to 32 URL-safe characters. */
  topic?: string
}

const encoder = new TextEncoder()

export function base64url(bytes: Uint8Array) {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function fromBase64url(text: string) {
  const base64 = text.replace(/-/g, '+').replace(/_/g, '/')
  const binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4))
  return Uint8Array.from(binary, (char) => char.charCodeAt(0))
}

function concat(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((total, part) => total + part.length, 0))
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

/** A new VAPID key pair. */
export async function generateVapidKeys(subject: string): Promise<VapidKeys> {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair
  const publicKey = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey) as ArrayBuffer)
  const privateJwk = await crypto.subtle.exportKey('jwk', pair.privateKey) as JWK
  return { publicKey: base64url(publicKey), privateJwk, subject }
}

async function hkdf(salt: Uint8Array<ArrayBuffer>, ikm: Uint8Array<ArrayBuffer>, info: Uint8Array<ArrayBuffer>, bytes: number) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits'])
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, bytes * 8))
}

/** Encrypts a payload for one browser (RFC 8291). Returns the request body. */
export async function encryptPayload(target: Pick<PushTarget, 'p256dh' | 'auth'>, payload: Uint8Array,
  salt = crypto.getRandomValues(new Uint8Array(16))) {
  const clientPublic = fromBase64url(target.p256dh)
  const authSecret = fromBase64url(target.auth)
  const clientKey = await crypto.subtle.importKey('raw', clientPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  const local = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair
  const localPublic = new Uint8Array(await crypto.subtle.exportKey('raw', local.publicKey) as ArrayBuffer)
  // Workers' types call this field $public, but the runtime (like every browser) reads `public`.
  const ecdh = { name: 'ECDH', public: clientKey } as unknown as Parameters<typeof crypto.subtle.deriveBits>[0]
  const shared = new Uint8Array(await crypto.subtle.deriveBits(ecdh, local.privateKey, 256))

  const keyInfo = concat(encoder.encode('WebPush: info\0'), clientPublic, localPublic)
  const ikm = await hkdf(authSecret, shared, keyInfo, 32)
  const contentKey = await hkdf(salt, ikm, encoder.encode('Content-Encoding: aes128gcm\0'), 16)
  const nonce = await hkdf(salt, ikm, encoder.encode('Content-Encoding: nonce\0'), 12)

  const aes = await crypto.subtle.importKey('raw', contentKey, 'AES-GCM', false, ['encrypt'])
  // One record, ended by the 0x02 delimiter.
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce },
    aes, concat(payload, new Uint8Array([2]))))
  const header = new Uint8Array(16 + 4 + 1)
  header.set(salt, 0)
  new DataView(header.buffer).setUint32(16, 4096)
  header[20] = localPublic.length
  return concat(header, localPublic, cipher)
}

/** The Authorization header that proves the push comes from this server (RFC 8292). */
export async function vapidAuthorization(endpoint: string, keys: VapidKeys, now = Date.now()) {
  const key = await importJWK(keys.privateJwk, 'ES256')
  const token = await new SignJWT({})
    .setProtectedHeader({ alg: 'ES256', typ: 'JWT' })
    .setAudience(new URL(endpoint).origin)
    .setSubject(keys.subject)
    .setExpirationTime(Math.floor(now / 1000) + 12 * 60 * 60)
    .sign(key)
  return `vapid t=${token}, k=${keys.publicKey}`
}

/** Sends one push. Returns the push service's HTTP status (201 = accepted, 404/410 = gone for good). */
export async function sendPush(target: PushTarget, payload: unknown, keys: VapidKeys, options: PushOptions,
  send: typeof fetch = fetch) {
  const body = await encryptPayload(target, encoder.encode(JSON.stringify(payload)))
  const headers: Record<string, string> = {
    Authorization: await vapidAuthorization(target.endpoint, keys),
    'Content-Encoding': 'aes128gcm',
    'Content-Type': 'application/octet-stream',
    TTL: String(options.ttl),
    Urgency: options.urgency ?? 'normal',
  }
  if (options.topic) headers.Topic = options.topic
  const response = await send(target.endpoint, { method: 'POST', headers, body })
  return { status: response.status, detail: response.ok ? '' : (await response.text()).slice(0, 300) }
}
