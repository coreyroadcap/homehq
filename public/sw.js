// HomeHQ service worker: shows push notifications and opens the right page when one is tapped.
// It deliberately has no fetch handler, so pages and data always come straight from the server
// and the app's own update check (src/app/app-update.tsx) keeps working as before.

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

self.addEventListener('push', (event) => {
  let data
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = { body: event.data ? event.data.text() : '' }
  }
  // iPhones require every push to show a notification, so always show one.
  event.waitUntil(self.registration.showNotification(data.title || 'HomeHQ', {
    body: data.body || '',
    tag: data.tag || undefined,
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    data: { url: typeof data.url === 'string' && data.url.startsWith('/') ? data.url : '/' },
  }))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = (event.notification.data && event.notification.data.url) || '/'
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    const open = windows[0]
    if (open) {
      await open.focus()
      // The app routes there itself, so nothing reloads.
      open.postMessage({ type: 'homehq-open', url })
      return
    }
    await self.clients.openWindow(url)
  })())
})
