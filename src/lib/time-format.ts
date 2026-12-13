/**
 * All clock times in HomeHQ use 24-hour time (corey, 2026-12-13), whatever the device's own setting.
 * Keep every time-of-day format here so nothing slips back to AM/PM.
 */

/** An instant as 24-hour time in a time zone: '15:04', or '15:04:09' with seconds. */
export function formatTime(instant: number | Date, timeZone?: string, { seconds = false } = {}) {
  return new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit', minute: '2-digit', ...(seconds ? { second: '2-digit' } : {}), hourCycle: 'h23', timeZone,
  }).format(instant)
}

/** A date and 24-hour time, e.g. 'Sat, Dec 13, 15:04'. */
export function formatDateTime(instant: number | Date, timeZone?: string) {
  const date = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', timeZone }).format(instant)
  return `${date}, ${formatTime(instant, timeZone)}`
}

/** A wall-clock time from an ISO string ('2026-12-12T15:00' or '15:00') as '15:00'. */
export function clockTime(value: string) {
  const match = /(?:^|T)(\d\d):(\d\d)/.exec(value)
  return match ? `${match[1]}:${match[2]}` : value
}
