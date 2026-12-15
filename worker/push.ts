// Push notifications: which phones get them, and what gets sent when.
// Sent: event reminders (at the reminder time set on each event) and one morning upkeep summary.
// Ordinary to-dos never notify.
import { Temporal } from '@js-temporal/polyfill'
import type { JWK } from 'jose'
import { addDays, eventOccurrences } from '../shared/occurrences'
import { combinedState, meterMap, type MaintenanceData } from '../shared/maintenance'
import type { CalendarEvent } from '../shared/schema'
import { getMaintenance } from './maintenance'
import { getEvents, getHousehold, UserError, type Db } from './store'
import { generateVapidKeys, sendPush, type PushOptions, type PushTarget, type VapidKeys } from './webpush'

export interface PushMessage {
  /** Sent once per key. */
  key: string
  title: string
  body: string
  /** Page the notification opens. */
  url: string
  /** A newer notification with the same tag replaces the older one on the phone. */
  tag: string
  options: PushOptions
}

/** How far back a missed minute still sends (the scheduler can skip a run now and then). */
export const LOOKBACK_MINUTES = 10
/** Upkeep summary goes out at this local hour, or as soon after as the scheduler runs, until UPKEEP_UNTIL_HOUR. */
export const UPKEEP_HOUR = 7
const UPKEEP_UNTIL_HOUR = 10

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const base64urlKey = /^[A-Za-z0-9_-]+={0,2}$/

function time24(instant: Temporal.Instant, zone: string) {
  return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: zone })
    .format(instant.epochMilliseconds)
}

function dayLabel(day: string, today: string) {
  if (day === today) return 'Today'
  if (day === addDays(today, 1)) return 'Tomorrow'
  return new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${day}T00:00:00Z`))
}

/** Event reminders whose time came in the last few minutes. */
export function dueEventReminders(events: CalendarEvent[], now: Temporal.Instant, zone: string): PushMessage[] {
  const today = now.toZonedDateTimeISO(zone).toPlainDate().toString()
  // Reminders can be up to a week ahead, and an all-day event can start a day early in another zone.
  const occurrences = eventOccurrences(events, addDays(today, -1), addDays(today, 9), zone)
  const earliest = now.subtract({ minutes: LOOKBACK_MINUTES })
  const messages: PushMessage[] = []
  for (const occurrence of occurrences) {
    const reminder = occurrence.event.reminder
    if (!reminder) continue
    const due = occurrence.startInstant.subtract({ minutes: reminder.offset_minutes })
    if (Temporal.Instant.compare(due, now) > 0 || Temporal.Instant.compare(due, earliest) <= 0) continue
    const { event } = occurrence
    const day = dayLabel(occurrence.firstDay, today)
    const when = event.all_day ? `${day}, all day` : `${day} at ${time24(occurrence.startInstant, zone)}`
    const identity = `${occurrence.seriesId}:${occurrence.originalStart}`
    messages.push({
      key: `event:${identity}:${reminder.offset_minutes}`,
      title: event.title,
      body: event.location ? `${when} · ${event.location}` : when,
      url: `/calendar?${new URLSearchParams({ event: occurrence.seriesId, occurrence: occurrence.originalStart, date: occurrence.firstDay })}`,
      tag: `event-${identity}`,
      options: { ttl: 60 * 60, urgency: 'high' },
    })
  }
  return messages
}

/** The morning upkeep summary: what is due today or overdue. Null outside the morning window or when nothing is due. */
export function upkeepSummary(data: MaintenanceData, now: Temporal.Instant, zone: string): PushMessage | null {
  const local = now.toZonedDateTimeISO(zone)
  if (local.hour < UPKEEP_HOUR || local.hour >= UPKEEP_UNTIL_HOUR) return null
  const today = local.toPlainDate().toString()
  const meters = meterMap(data)
  const due = data.items.filter((item) => {
    const state = combinedState(item, today, item.asset_id ? meters.get(item.asset_id) ?? null : null)
    return state === 'overdue' || state === 'today'
  })
  if (!due.length) return null
  const titles = due.map(({ title }) => title)
  const body = titles.length === 1 ? titles[0]
    : titles.length <= 3 ? titles.join(', ') : `${titles.slice(0, 3).join(', ')} and ${titles.length - 3} more`
  return {
    key: `upkeep:${today}`,
    title: due.length === 1 ? 'Upkeep due today' : `${due.length} upkeep jobs due`,
    body,
    url: '/todo/upkeep',
    tag: 'upkeep',
    options: { ttl: 6 * 60 * 60, urgency: 'normal' },
  }
}

// Keys and subscriptions

interface SettingsRow { public_key: string; private_jwk: string; subject: string }

const toKeys = (row: SettingsRow): VapidKeys => ({
  publicKey: row.public_key, privateJwk: JSON.parse(row.private_jwk) as JWK, subject: row.subject,
})

async function storedKeys(db: Db) {
  const row = (await db.all<SettingsRow>('select public_key, private_jwk, subject from push_settings where id = 1'))[0]
  return row ? toKeys(row) : null
}

/** The server's VAPID keys, made the first time they're needed. `origin` is the app's address, used as the contact. */
export async function vapidKeys(db: Db, origin: string) {
  const existing = await storedKeys(db)
  if (existing) return existing
  const keys = await generateVapidKeys(origin)
  await db.batch([{
    sql: 'insert into push_settings(id, public_key, private_jwk, subject, created_at) values (1, ?, ?, ?, ?) on conflict(id) do nothing',
    params: [keys.publicKey, JSON.stringify(keys.privateJwk), keys.subject, new Date().toISOString()],
  }])
  // Another request may have won the race; use whatever was saved.
  return (await storedKeys(db))!
}

export interface SubscriptionInput {
  householdId: string
  deviceId: string | null
  label: string | null
  endpoint: string
  p256dh: string
  auth: string
}

export function readSubscription(args: Record<string, unknown>): SubscriptionInput {
  const { p_household_id: householdId, p_device_id: deviceId, p_label: label, p_endpoint: endpoint, p_p256dh: p256dh, p_auth: auth } = args
  if (typeof householdId !== 'string' || !uuid.test(householdId)) throw new UserError('Missing household.')
  if (typeof endpoint !== 'string' || !endpoint.startsWith('https://') || endpoint.length > 2000) {
    throw new UserError('This browser gave an unusable notification address.')
  }
  if (typeof p256dh !== 'string' || !base64urlKey.test(p256dh) || typeof auth !== 'string' || !base64urlKey.test(auth)) {
    throw new UserError('This browser gave unusable notification keys.')
  }
  return {
    householdId, endpoint, p256dh, auth,
    deviceId: typeof deviceId === 'string' && uuid.test(deviceId) ? deviceId : null,
    label: typeof label === 'string' && label.trim() ? label.trim().slice(0, 80) : null,
  }
}

export async function savePushSubscription(db: Db, input: SubscriptionInput, email: string) {
  const now = new Date().toISOString()
  await db.batch([
    // A device that turns notifications on again replaces its old subscription.
    ...(input.deviceId ? [{ sql: 'delete from push_subscriptions where device_id = ? and endpoint <> ?', params: [input.deviceId, input.endpoint] }] : []),
    {
      sql: `insert into push_subscriptions(id, household_id, endpoint, p256dh, auth, email, device_id, label, created_at)
            values (?, ?, ?, ?, ?, ?, ?, ?, ?)
            on conflict(endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth, email = excluded.email,
              device_id = excluded.device_id, label = excluded.label, household_id = excluded.household_id`,
      params: [crypto.randomUUID(), input.householdId, input.endpoint, input.p256dh, input.auth, email, input.deviceId, input.label, now],
    },
  ])
}

export async function deletePushSubscription(db: Db, endpoint: unknown) {
  if (typeof endpoint !== 'string') throw new UserError('Missing endpoint.')
  await db.batch([{ sql: 'delete from push_subscriptions where endpoint = ?', params: [endpoint] }])
}

interface SubscriptionRow extends PushTarget { id: string }

type Sender = (target: PushTarget, payload: unknown, keys: VapidKeys, options: PushOptions) => Promise<{ status: number; detail: string }>

/** Sends one message to each subscription. Subscriptions the push service says are gone are removed. */
async function deliver(db: Db, keys: VapidKeys, subscriptions: SubscriptionRow[], message: Omit<PushMessage, 'key'>, send: Sender) {
  const payload = { title: message.title, body: message.body, url: message.url, tag: message.tag }
  const results = await Promise.all(subscriptions.map(async (subscription) => {
    try {
      return { subscription, ...(await send(subscription, payload, keys, message.options)) }
    } catch (error) {
      return { subscription, status: 0, detail: error instanceof Error ? error.message : String(error) }
    }
  }))
  const now = new Date().toISOString()
  const gone = results.filter(({ status }) => status === 404 || status === 410)
  const sent = results.filter(({ status }) => status >= 200 && status < 300)
  for (const { status, detail } of results) {
    if (status !== 404 && status !== 410 && (status < 200 || status >= 300)) console.warn(`Push failed (${status}): ${detail}`)
  }
  await db.batch([
    ...gone.map(({ subscription }) => ({ sql: 'delete from push_subscriptions where id = ?', params: [subscription.id] })),
    ...sent.map(({ subscription }) => ({ sql: 'update push_subscriptions set last_sent_at = ? where id = ?', params: [now, subscription.id] })),
  ])
  return { sent: sent.length, gone: gone.length, failed: results.length - sent.length - gone.length }
}

/** The "Send a test notification" button: one push to the phone that asked. */
export async function sendTestPush(db: Db, endpoint: unknown, origin: string, send: Sender = sendPush) {
  if (typeof endpoint !== 'string') throw new UserError('Missing endpoint.')
  const subscription = (await db.all<SubscriptionRow>(
    'select id, endpoint, p256dh, auth from push_subscriptions where endpoint = ?', endpoint))[0]
  if (!subscription) throw new UserError('Notifications aren’t on for this device. Turn them on first.')
  const household = await getHousehold(db)
  const zone = household?.time_zone ?? 'UTC'
  const result = await deliver(db, await vapidKeys(db, origin), [subscription], {
    title: 'HomeHQ test',
    body: `Notifications are working. Sent at ${time24(Temporal.Now.instant(), zone)}.`,
    url: '/settings/notifications', tag: 'test', options: { ttl: 5 * 60, urgency: 'high' },
  }, send)
  if (result.gone) throw new UserError('This device’s notification sign-up has expired. Turn notifications on again.')
  if (result.failed) throw new UserError('The push service didn’t accept the test. Try again in a minute.')
  return result
}

/** Runs every minute from the Worker's schedule. */
export async function runScheduledPush(db: Db, now = Temporal.Now.instant(), send: Sender = sendPush) {
  const subscriptions = await db.all<SubscriptionRow & { household_id: string }>(
    'select id, household_id, endpoint, p256dh, auth from push_subscriptions')
  if (!subscriptions.length) return { sent: 0 }
  const keys = await storedKeys(db)
  const household = await getHousehold(db)
  if (!keys || !household) return { sent: 0 }
  const targets = subscriptions.filter(({ household_id }) => household_id === household.id)

  const messages = dueEventReminders(await getEvents(db, household.id), now, household.time_zone)
  const upkeep = upkeepSummary(await getMaintenance(db, household.id), now, household.time_zone)
  if (upkeep) messages.push(upkeep)

  let sent = 0
  for (const message of messages) {
    // Claim the message first so an overlapping run can't send it twice.
    const claimed = await db.all<{ key: string }>(
      'insert into push_deliveries(key, sent_at) values (?, ?) on conflict(key) do nothing returning key',
      message.key, now.toString())
    if (!claimed.length) continue
    sent += (await deliver(db, keys, targets, message, send)).sent
  }
  await db.batch([{
    sql: 'delete from push_deliveries where sent_at < ?', params: [now.subtract({ hours: 24 * 30 }).toString()],
  }])
  return { sent }
}
