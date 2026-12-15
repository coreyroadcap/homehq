// Push notifications: encryption and VAPID against the RFCs, what gets sent when, and delivery bookkeeping.
import { readdirSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { Temporal } from '@js-temporal/polyfill'
import { importJWK, jwtVerify } from 'jose'
import { describe, expect, it } from 'vitest'
import type { MaintenanceData, MaintenanceItem } from '../shared/maintenance'
import type { CalendarEvent } from '../shared/schema'
import {
  dueEventReminders, readSubscription, runScheduledPush, savePushSubscription, sendTestPush, upkeepSummary, vapidKeys,
} from './push'
import { saveCalendarEvent, type Db, type Value } from './store'
import { base64url, encryptPayload, fromBase64url, generateVapidKeys, vapidAuthorization } from './webpush'

const zone = 'America/New_York'
const home = '10000000-0000-4000-8000-000000000001'
const at = (wall: string) => Temporal.PlainDateTime.from(wall).toZonedDateTime(zone).toInstant()

async function hkdf(salt: Uint8Array<ArrayBuffer>, ikm: Uint8Array<ArrayBuffer>, info: Uint8Array<ArrayBuffer>, bytes: number) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits'])
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, bytes * 8))
}

/** A browser's side of a push subscription, able to decrypt what the Worker sends (RFC 8291). */
async function fakeBrowser() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair
  const publicRaw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))
  const auth = crypto.getRandomValues(new Uint8Array(16))
  const keys = { p256dh: base64url(publicRaw), auth: base64url(auth) }
  async function decrypt(body: Uint8Array) {
    const salt = body.slice(0, 16)
    const idLength = body[20]
    const serverPublic = body.slice(21, 21 + idLength)
    const cipher = body.slice(21 + idLength)
    const serverKey = await crypto.subtle.importKey('raw', serverPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
    const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: serverKey }, pair.privateKey, 256))
    const enc = new TextEncoder()
    const info: Uint8Array<ArrayBuffer> = new Uint8Array([...enc.encode('WebPush: info\0'), ...publicRaw, ...serverPublic])
    const ikm = await hkdf(auth, shared, info, 32)
    const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16)
    const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12)
    const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt'])
    const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, aes, cipher))
    expect(plain.at(-1)).toBe(2)
    return new TextDecoder().decode(plain.slice(0, -1))
  }
  return { keys, decrypt }
}

describe('web push protocol', () => {
  it('encrypts a payload the browser can decrypt', async () => {
    const browser = await fakeBrowser()
    const body = await encryptPayload(browser.keys, new TextEncoder().encode('{"title":"Fixture"}'))
    expect(new DataView(body.buffer).getUint32(16)).toBe(4096)
    expect(body[20]).toBe(65)
    expect(await browser.decrypt(body)).toBe('{"title":"Fixture"}')
  })

  it('signs a VAPID token the push service can check with the public key', async () => {
    const keys = await generateVapidKeys('https://homehq.example')
    expect(fromBase64url(keys.publicKey)).toHaveLength(65)
    const header = await vapidAuthorization('https://web.push.apple.com/abc123', keys)
    const [, token, publicKey] = /^vapid t=(.+), k=(.+)$/.exec(header)!
    expect(publicKey).toBe(keys.publicKey)
    const raw = fromBase64url(publicKey)
    const jwk = { kty: 'EC', crv: 'P-256', x: base64url(raw.slice(1, 33)), y: base64url(raw.slice(33)) }
    const { payload } = await jwtVerify(token, await importJWK(jwk, 'ES256'))
    expect(payload.aud).toBe('https://web.push.apple.com')
    expect(payload.sub).toBe('https://homehq.example')
    expect(payload.exp! - Date.now() / 1000).toBeLessThanOrEqual(24 * 60 * 60)
  })
})

const event = (overrides: Partial<CalendarEvent>): CalendarEvent => ({
  id: '30000000-0000-4000-8000-000000000001', household_id: home, title: 'Fixture dentist', description: null,
  location: null, all_day: false, start_wall: '2026-12-15T14:30:00', end_wall: '2026-12-15T15:30:00',
  start_at: null, end_at: null, time_zone: zone, color: null, recurrence_rule: null, recurrence_stop: null,
  created_by: null, created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z',
  members: [], reminder: { offset_minutes: 15 }, exceptions: [], ...overrides,
} as CalendarEvent)

describe('event reminders', () => {
  it('sends at the reminder time, with 24-hour time and location', () => {
    const events = [event({ location: 'Fixture clinic' })]
    expect(dueEventReminders(events, at('2026-12-15T14:14'), zone)).toEqual([])
    const [message] = dueEventReminders(events, at('2026-12-15T14:15'), zone)
    expect(message.title).toBe('Fixture dentist')
    expect(message.body).toBe('Today at 14:30 · Fixture clinic')
    expect(message.url).toContain('/calendar?event=30000000-0000-4000-8000-000000000001')
    // Still sends if the scheduler missed a few minutes, but not long after.
    expect(dueEventReminders(events, at('2026-12-15T14:24'), zone)).toHaveLength(1)
    expect(dueEventReminders(events, at('2026-12-15T14:26'), zone)).toEqual([])
  })

  it('stays silent for events without a reminder', () => {
    expect(dueEventReminders([event({ reminder: null })], at('2026-12-15T14:30'), zone)).toEqual([])
  })

  it('reminds for each repeat, a day ahead', () => {
    const weekly = event({ recurrence_rule: 'FREQ=WEEKLY', reminder: { offset_minutes: 1440 } })
    const [message] = dueEventReminders([weekly], at('2026-12-21T14:30'), zone)
    expect(message.body).toBe('Tomorrow at 14:30')
    expect(message.key).toBe('event:30000000-0000-4000-8000-000000000001:2026-12-22T14:30:00:1440')
  })

  it('labels all-day events', () => {
    const allDay = event({ all_day: true, start_wall: '2026-12-17T00:00:00', end_wall: '2026-12-18T00:00:00', reminder: { offset_minutes: 1440 } })
    expect(dueEventReminders([allDay], at('2026-12-16T00:05'), zone)[0].body).toBe('Tomorrow, all day')
  })
})

const item = (title: string, overrides: Partial<MaintenanceItem>): MaintenanceItem => ({
  id: crypto.randomUUID(), household_id: home, group_id: 'g', title, notes: null, interval_count: 1, interval_unit: 'month',
  cadence: 'from_done', next_due: null, last_done: null, asset_id: null, usage_interval: null, last_done_meter: null,
  season_months: null, season_day: null, sort_order: 0, created_at: '', updated_at: '', ...overrides,
})
const upkeep = (items: MaintenanceItem[]): MaintenanceData => ({ groups: [], items, log: [], assets: [], readings: [], parts: [] })

describe('upkeep summary', () => {
  const data = upkeep([
    item('Fixture filter', { next_due: '2026-12-15' }),
    item('Fixture gutters', { next_due: '2026-12-01' }),
    item('Fixture later', { next_due: '2027-01-15' }),
  ])

  it('lists what is due today or overdue, in the morning only', () => {
    expect(upkeepSummary(data, at('2026-12-15T06:59'), zone)).toBeNull()
    const message = upkeepSummary(data, at('2026-12-15T07:00'), zone)!
    expect(message.title).toBe('2 upkeep jobs due')
    expect(message.body).toBe('Fixture filter, Fixture gutters')
    expect(message.key).toBe('upkeep:2026-12-15')
    expect(upkeepSummary(data, at('2026-12-15T10:00'), zone)).toBeNull()
  })

  it('sends nothing when nothing is due', () => {
    expect(upkeepSummary(upkeep([item('Fixture later', { next_due: '2027-01-15' })]), at('2026-12-15T07:00'), zone)).toBeNull()
  })
})

function sqliteDb() {
  const raw = new DatabaseSync(':memory:')
  raw.exec('pragma foreign_keys = on')
  const dir = new URL('../migrations/', import.meta.url)
  for (const file of readdirSync(dir).filter((name) => name.endsWith('.sql')).sort()) raw.exec(readFileSync(new URL(file, dir), 'utf8'))
  const db: Db = {
    async all<T>(sql: string, ...params: Value[]) { return raw.prepare(sql).all(...params) as T[] },
    async batch(statements) {
      raw.exec('begin')
      try {
        for (const { sql, params } of statements) raw.prepare(sql).run(...params)
        raw.exec('commit')
      } catch (error) {
        raw.exec('rollback')
        throw error
      }
    },
  }
  raw.prepare(`insert into households(id, name, time_zone, setup_step, created_at) values (?, 'Fixture home', ?, 4, '2026-01-01T00:00:00Z')`).run(home, zone)
  return { db, raw }
}

const subscription = (n: number, deviceId: string | null = null) => readSubscription({
  p_household_id: home, p_device_id: deviceId, p_label: `Fixture phone ${n}`, p_endpoint: `https://push.example/${n}`,
  p_p256dh: 'B'.repeat(87), p_auth: 'A'.repeat(22),
})

describe('subscriptions and delivery', () => {
  it('makes VAPID keys once and keeps them', async () => {
    const { db } = sqliteDb()
    const first = await vapidKeys(db, 'https://homehq.example')
    expect((await vapidKeys(db, 'https://other.example')).publicKey).toBe(first.publicKey)
  })

  it('replaces a device’s old subscription and refuses bad input', async () => {
    const { db, raw } = sqliteDb()
    const device = '50000000-0000-4000-8000-000000000001'
    await savePushSubscription(db, subscription(1, device), 'fixture@example.com')
    await savePushSubscription(db, subscription(2, device), 'fixture@example.com')
    await savePushSubscription(db, subscription(2, device), 'fixture@example.com')
    expect(raw.prepare('select endpoint from push_subscriptions').all()).toEqual([{ endpoint: 'https://push.example/2' }])
    expect(() => readSubscription({ p_household_id: home, p_endpoint: 'http://push.example', p_p256dh: 'x', p_auth: 'y' })).toThrow()
  })

  it('sends each reminder once to every phone and drops phones that unsubscribed', async () => {
    const { db, raw } = sqliteDb()
    await vapidKeys(db, 'https://homehq.example')
    await savePushSubscription(db, subscription(1), 'one@example.com')
    await savePushSubscription(db, subscription(2), 'two@example.com')
    await saveCalendarEvent(db, {
      householdId: home, newId: '30000000-0000-4000-8000-000000000009', scope: 'series',
      data: { title: 'Fixture recital', start_wall: '2026-12-15T18:00', end_wall: '2026-12-15T19:00', time_zone: zone,
        all_day: false, recurrence_rule: null, member_ids: [], reminder_minutes: 30 },
    })
    const sent: { endpoint: string; payload: unknown }[] = []
    const send = async (target: { endpoint: string }, payload: unknown) => {
      sent.push({ endpoint: target.endpoint, payload })
      return { status: target.endpoint.endsWith('/2') ? 410 : 201, detail: '' }
    }
    expect(await runScheduledPush(db, at('2026-12-15T17:29'), send)).toEqual({ sent: 0 })
    expect(await runScheduledPush(db, at('2026-12-15T17:30'), send)).toEqual({ sent: 1 })
    expect(sent).toHaveLength(2)
    expect(sent[0].payload).toMatchObject({ title: 'Fixture recital', body: 'Today at 18:00' })
    expect(raw.prepare('select endpoint from push_subscriptions').all()).toEqual([{ endpoint: 'https://push.example/1' }])
    // The next minute doesn't send it again.
    expect(await runScheduledPush(db, at('2026-12-15T17:31'), send)).toEqual({ sent: 0 })
    expect(sent).toHaveLength(2)
  })

  it('sends a test only to the phone that asked', async () => {
    const { db } = sqliteDb()
    await savePushSubscription(db, subscription(1), 'one@example.com')
    await savePushSubscription(db, subscription(2), 'two@example.com')
    const sent: string[] = []
    await sendTestPush(db, 'https://push.example/1', 'https://homehq.example', async (target) => {
      sent.push(target.endpoint)
      return { status: 201, detail: '' }
    })
    expect(sent).toEqual(['https://push.example/1'])
    await expect(sendTestPush(db, 'https://push.example/9', 'https://homehq.example')).rejects.toThrow('Turn them on first')
    await expect(sendTestPush(db, 'https://push.example/1', 'https://homehq.example', async () => ({ status: 410, detail: '' })))
      .rejects.toThrow('expired')
  })
})
