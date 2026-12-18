// Fill in browser features that older Safari (such as an old iPad) does not have.
// Import this first in main.tsx so it runs before any app code.

// Safari added AbortController in 12.1, and the router needs it on every page. This only installs itself where it is missing.
import 'abortcontroller-polyfill/dist/polyfill-patch-fetch'

// Safari added addEventListener on media queries in 14. Older versions only have addListener,
// and may not expose a global MediaQueryList, so find the prototype from a real query.
type MediaListener = (event: MediaQueryListEvent) => void
type LegacyMediaQueryList = {
  addListener: (listener: MediaListener) => void
  removeListener: (listener: MediaListener) => void
  addEventListener?: (type: string, listener: MediaListener) => void
  removeEventListener?: (type: string, listener: MediaListener) => void
}
const mediaPrototype = typeof window.matchMedia === 'function'
  ? Object.getPrototypeOf(window.matchMedia('all')) as LegacyMediaQueryList | null
  : null
if (mediaPrototype && typeof mediaPrototype.addEventListener !== 'function' && typeof mediaPrototype.addListener === 'function') {
  mediaPrototype.addEventListener = function addEventListener(this: LegacyMediaQueryList, type: string, listener: MediaListener) {
    if (type === 'change') this.addListener(listener)
  }
  mediaPrototype.removeEventListener = function removeEventListener(this: LegacyMediaQueryList, type: string, listener: MediaListener) {
    if (type === 'change') this.removeListener(listener)
  }
}

// Safari added crypto.randomUUID in 15.4. getRandomValues has been there since Safari 11.
if (typeof crypto !== 'undefined' && typeof crypto.randomUUID !== 'function' && typeof crypto.getRandomValues === 'function') {
  Object.defineProperty(crypto, 'randomUUID', {
    configurable: true,
    writable: true,
    value: function randomUUID() {
      const bytes = crypto.getRandomValues(new Uint8Array(16))
      bytes[6] = (bytes[6] & 0x0f) | 0x40
      bytes[8] = (bytes[8] & 0x3f) | 0x80
      const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
    },
  })
}

// Safari added Intl.supportedValuesOf in 15.4. Offer the common US zones plus the device's own zone.
if (typeof Intl.supportedValuesOf !== 'function') {
  const usZones = [
    'America/New_York', 'America/Chicago', 'America/Denver', 'America/Phoenix', 'America/Los_Angeles',
    'America/Anchorage', 'Pacific/Honolulu', 'UTC',
  ]
  Object.defineProperty(Intl, 'supportedValuesOf', {
    configurable: true,
    writable: true,
    value: function supportedValuesOf(key: string) {
      if (key !== 'timeZone') return []
      const own = Intl.DateTimeFormat().resolvedOptions().timeZone
      return Array.from(new Set(own ? [own, ...usZones] : usZones)).sort()
    },
  })
}

// Safari added <dialog> in 15.4. Older versions draw it as a plain box, so open it as a fixed overlay instead.
export function openModal(element: HTMLDialogElement) {
  if (typeof element.showModal === 'function') {
    element.showModal()
    return
  }
  element.setAttribute('open', '')
  element.classList.add('dialog-fallback')
}

export function closeModal(element: HTMLDialogElement) {
  if (typeof element.close === 'function') element.close()
  else element.removeAttribute('open')
}
