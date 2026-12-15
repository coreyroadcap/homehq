// Push notifications on this device. On iPhone they work only in the Home Screen app (iOS 16.4 or later).
import { useCallback, useEffect, useState } from 'react'
import { apiGet, apiRpc } from '@/lib/api'
import { getDeviceId } from '@/features/household/household'

export type PushStatus =
  | 'loading'
  /** iPhone/iPad in Safari: works only after Add to Home Screen. */
  | 'needs-home-screen'
  | 'unsupported'
  /** Turned off in the phone's settings. */
  | 'blocked'
  | 'off'
  | 'on'

export const pushStatusLabel: Record<PushStatus, string> = {
  loading: '…', 'needs-home-screen': 'Home Screen app only', unsupported: 'Not available', blocked: 'Blocked', off: 'Off', on: 'On',
}

function isAppleMobile() {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}

function isHomeScreenApp() {
  return window.matchMedia('(display-mode: standalone)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true
}

export function pushSupported() {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
}

/** Registers the service worker that shows notifications. Safe to call on every load. */
export function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || import.meta.env.DEV) return
  navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch((error: unknown) => {
    console.warn('Service worker not registered', error)
  })
}

function keyBytes(base64url: string) {
  const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/')
  const binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4))
  return Uint8Array.from(binary, (char) => char.charCodeAt(0))
}

function toBase64url(buffer: ArrayBuffer | null) {
  if (!buffer) return ''
  let binary = ''
  for (const byte of new Uint8Array(buffer)) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function subscriptionArgs(householdId: string, deviceLabel: string | undefined, subscription: PushSubscription) {
  return {
    p_household_id: householdId, p_device_id: getDeviceId(), p_label: deviceLabel ?? null,
    p_endpoint: subscription.endpoint,
    p_p256dh: toBase64url(subscription.getKey('p256dh')), p_auth: toBase64url(subscription.getKey('auth')),
  }
}

async function registration() {
  const existing = await navigator.serviceWorker.getRegistration('/')
  if (existing) return existing
  await navigator.serviceWorker.register('/sw.js', { scope: '/' })
  return navigator.serviceWorker.ready
}

async function currentStatus(): Promise<{ status: PushStatus; subscription: PushSubscription | null }> {
  if (!pushSupported()) {
    return { status: isAppleMobile() && !isHomeScreenApp() ? 'needs-home-screen' : 'unsupported', subscription: null }
  }
  if (Notification.permission === 'denied') return { status: 'blocked', subscription: null }
  const subscription = await (await registration()).pushManager.getSubscription()
  return { status: subscription && Notification.permission === 'granted' ? 'on' : 'off', subscription }
}

/** Just whether notifications are on here, for the Settings list. */
export function usePushStatus() {
  const [status, setStatus] = useState<PushStatus>('loading')
  useEffect(() => {
    let cancelled = false
    currentStatus().then(({ status }) => { if (!cancelled) setStatus(status) }, () => { if (!cancelled) setStatus('unsupported') })
    return () => { cancelled = true }
  }, [])
  return status
}

/**
 * State and actions for notifications on this device.
 * The server key and service worker are loaded ahead of time, so tapping "Turn on" asks for permission
 * straight away (iPhones only show the prompt in direct response to a tap).
 */
export function usePushNotifications(householdId: string, deviceLabel: string | undefined) {
  const [status, setStatus] = useState<PushStatus>('loading')
  const [subscription, setSubscription] = useState<PushSubscription | null>(null)
  const [serverKey, setServerKey] = useState<string | null>(null)
  const [worker, setWorker] = useState<ServiceWorkerRegistration | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    try {
      const current = await currentStatus()
      setStatus(current.status)
      setSubscription(current.subscription)
    } catch {
      setStatus('unsupported')
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      await refresh()
      if (!pushSupported() || cancelled) return
      try {
        const [key, reg] = await Promise.all([apiGet<{ public_key: string }>('push/key'), registration()])
        if (!cancelled) {
          setServerKey(key.public_key)
          setWorker(reg)
        }
      } catch (caught) {
        if (!cancelled) setError(caught instanceof Error ? caught.message : 'Notifications could not be set up.')
      }
    })()
    return () => { cancelled = true }
  }, [refresh])

  // Keep the server's copy in step with this device (it is dropped if the push service ever reports it gone).
  const endpoint = subscription?.endpoint
  useEffect(() => {
    if (!subscription || !endpoint) return
    void apiRpc('save_push_subscription', subscriptionArgs(householdId, deviceLabel, subscription)).catch(() => undefined)
    // Once per subscription.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [endpoint, householdId])

  const run = async (action: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      await action()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Something went wrong. Try again.')
    } finally {
      setBusy(false)
      await refresh()
    }
  }

  const turnOn = () => run(async () => {
    if (!worker || !serverKey) throw new Error('Still getting ready. Try again in a moment.')
    // Called right away from the tap, before anything else is awaited.
    const created = await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(serverKey) })
    await apiRpc('save_push_subscription', subscriptionArgs(householdId, deviceLabel, created))
    setNotice('Notifications are on for this device.')
  })

  const turnOff = () => run(async () => {
    if (!subscription) return
    await apiRpc('delete_push_subscription', { p_endpoint: subscription.endpoint })
    await subscription.unsubscribe()
    setNotice('Notifications are off for this device.')
  })

  const sendTest = () => run(async () => {
    if (!subscription) throw new Error('Turn notifications on first.')
    await apiRpc('send_test_push', { p_endpoint: subscription.endpoint })
    setNotice('Test sent. It should arrive in a few seconds.')
  })

  return { status, ready: !!worker && !!serverKey, busy, error, notice, turnOn, turnOff, sendTest }
}
