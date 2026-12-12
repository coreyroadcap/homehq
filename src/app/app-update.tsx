import { useEffect, useState } from 'react'

/**
 * Keeps an open HomeHQ (especially the iPhone home screen app, which has no reload button) on the latest deploy.
 *
 * - Checks /version.json when the app comes back to the foreground, when it reconnects, and every few minutes.
 * - Reloads by itself only when nobody is in the middle of something: no open dialog, no focused field,
 *   no form with unsaved typing, and no taps for a little while. Otherwise it shows a small "Refresh" prompt.
 * - In the home screen app, pulling down from the top of the page reloads it, like Safari's own pull-to-refresh.
 */

const CHECK_EVERY_MS = 5 * 60_000
const RECHECK_IDLE_MS = 15_000
const IDLE_BEFORE_AUTO_RELOAD_MS = 30_000
const PULL_TO_RELOAD_PX = 80

// Forms someone has typed in and not yet submitted. Cleared on submit or when the form leaves the page.
const dirtyForms = new Set<Element>()
// When someone last tapped, typed or scrolled.
const lastInteraction = { at: Date.now() }

function isEditing() {
  for (const form of dirtyForms) if (!form.isConnected) dirtyForms.delete(form)
  if (dirtyForms.size) return true
  if (document.querySelector('dialog[open], [role="dialog"], [aria-modal="true"]')) return true
  const active = document.activeElement
  if (active instanceof HTMLElement && active.isContentEditable) return true
  if (active instanceof HTMLTextAreaElement || active instanceof HTMLSelectElement) return true
  return active instanceof HTMLInputElement && !['button', 'submit', 'reset', 'checkbox', 'radio'].includes(active.type)
}

function isHomeScreenApp() {
  return window.matchMedia('(display-mode: standalone)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true
}

// The build we last reloaded for. If the page is still old after that reload (a stale cache somewhere),
// stop reloading on our own and just offer the button, so the app can never get stuck in a reload loop.
const reloadedForKey = 'homehq-reloaded-for-build'
function reloadedFor() {
  try { return window.sessionStorage.getItem(reloadedForKey) } catch { return null }
}
function reloadFor(build: string) {
  try { window.sessionStorage.setItem(reloadedForKey, build) } catch { /* Reload anyway. */ }
  window.location.reload()
}

/** The live build id when it differs from the running one, otherwise null. */
async function newBuildIsLive() {
  try {
    const response = await fetch('/version.json', { cache: 'no-store', credentials: 'same-origin' })
    if (!response.ok) return null
    const { build } = await response.json() as { build?: unknown }
    return typeof build === 'string' && build !== __HOMEHQ_BUILD__ ? build : null
  } catch {
    // Offline, or the sign-in expired (Access redirects); try again later.
    return null
  }
}

export function AppUpdater() {
  const [updateReady, setUpdateReady] = useState<string | null>(null)
  const [pull, setPull] = useState(0)
  // Track activity and unsaved typing.
  useEffect(() => {
    const touched = () => { lastInteraction.at = Date.now() }
    const typed = (event: Event) => {
      touched()
      const target = event.target
      if (target instanceof Element) dirtyForms.add(target.closest('form') ?? target)
    }
    const submitted = (event: Event) => { if (event.target instanceof Element) dirtyForms.delete(event.target) }
    const events = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const
    for (const name of events) window.addEventListener(name, touched, { passive: true, capture: true })
    document.addEventListener('input', typed, true)
    document.addEventListener('submit', submitted, true)
    return () => {
      for (const name of events) window.removeEventListener(name, touched, { capture: true })
      document.removeEventListener('input', typed, true)
      document.removeEventListener('submit', submitted, true)
    }
  }, [])

  // Look for a new deploy.
  useEffect(() => {
    if (import.meta.env.DEV) return
    let cancelled = false
    const check = async () => {
      if (document.visibilityState !== 'visible') return
      const build = await newBuildIsLive()
      if (build && !cancelled) setUpdateReady(build)
    }
    const onVisible = () => {
      // Coming back to the app counts as "away", so a waiting update can load straight away.
      if (document.visibilityState === 'visible') void check()
    }
    void check()
    const timer = window.setInterval(check, CHECK_EVERY_MS)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', check)
    window.addEventListener('pageshow', onVisible)
    return () => {
      cancelled = true
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', check)
      window.removeEventListener('pageshow', onVisible)
    }
  }, [])

  // Once an update is waiting, load it as soon as nobody is busy.
  useEffect(() => {
    if (!updateReady || reloadedFor() === updateReady) return
    const tryReload = () => {
      const idle = Date.now() - lastInteraction.at >= IDLE_BEFORE_AUTO_RELOAD_MS
      if (document.visibilityState === 'visible' && idle && !isEditing()) reloadFor(updateReady)
    }
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return
      // Time in the background counts as idle.
      lastInteraction.at = Math.min(lastInteraction.at, Date.now() - IDLE_BEFORE_AUTO_RELOAD_MS)
      tryReload()
    }
    tryReload()
    const timer = window.setInterval(tryReload, RECHECK_IDLE_MS)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [updateReady])

  // Pull down from the top to reload, in the home screen app only (Safari tabs already have this).
  useEffect(() => {
    if (!isHomeScreenApp()) return
    let startY: number | null = null
    let distance = 0
    const start = (event: TouchEvent) => {
      const target = event.target instanceof Element ? event.target : null
      const insideScroller = target?.closest('dialog, [role="dialog"], [data-no-pull-refresh]')
      startY = window.scrollY <= 0 && event.touches.length === 1 && !insideScroller && !isEditing()
        ? event.touches[0].clientY : null
      distance = 0
    }
    const move = (event: TouchEvent) => {
      if (startY === null) return
      if (window.scrollY > 0) { startY = null; setPull(0); return }
      distance = Math.max(0, event.touches[0].clientY - startY)
      setPull(Math.min(distance, PULL_TO_RELOAD_PX * 1.5))
    }
    const end = () => {
      if (startY !== null && distance >= PULL_TO_RELOAD_PX) window.location.reload()
      startY = null
      distance = 0
      setPull(0)
    }
    window.addEventListener('touchstart', start, { passive: true })
    window.addEventListener('touchmove', move, { passive: true })
    window.addEventListener('touchend', end)
    window.addEventListener('touchcancel', end)
    return () => {
      window.removeEventListener('touchstart', start)
      window.removeEventListener('touchmove', move)
      window.removeEventListener('touchend', end)
      window.removeEventListener('touchcancel', end)
    }
  }, [])

  const armed = pull >= PULL_TO_RELOAD_PX
  return (
    <>
      {pull > 10 && (
        <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)+0.5rem)] z-40 flex justify-center"
          style={{ transform: `translateY(${pull / 2}px)`, opacity: Math.min(1, pull / PULL_TO_RELOAD_PX) }}>
          <span className="rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium text-card-foreground shadow-md">
            {armed ? 'Release to refresh' : 'Pull to refresh'}
          </span>
        </div>
      )}
      {updateReady && (
        <div role="status" className="fixed inset-x-0 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-30 flex justify-center px-4 sm:bottom-6">
          <button type="button" onClick={() => window.location.reload()}
            className="flex min-h-11 items-center gap-2 rounded-full bg-primary px-4 text-sm font-medium text-primary-foreground shadow-lg">
            Update available · Tap to refresh
          </button>
        </div>
      )}
    </>
  )
}
