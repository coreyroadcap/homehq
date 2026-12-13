// Repeat rules for calendar events, shared by the app and the Worker.
// Rules are a small, validated subset of RFC 5545 RRULE text, always written in one canonical form:
//   FREQ=DAILY|WEEKLY|MONTHLY|YEARLY, optional INTERVAL=2..99,
//   weekly: optional BYDAY=SU,MO,... (+ WKST=SU when the interval is over 1),
//   monthly: optional BYDAY=2SA (the 2nd Saturday) or BYDAY=-1SA (the last Saturday).
// A plain 'FREQ=WEEKLY' still means "every week on the start's weekday", so rules saved before
// this format existed keep working unchanged.
import { Temporal } from '@js-temporal/polyfill'
import { RRule } from 'rrule'

export type Frequency = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY'
export type MonthlyMode = 'day' | 'nth' | 'last'
export interface Repeat {
  frequency: Frequency
  interval: number
  /** Weekdays for weekly rules, 0 = Sunday. */
  days: number[]
  monthly: MonthlyMode
}

export const dayCodes = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'] as const
export const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const shortDays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const frequencies: Frequency[] = ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY']
const units: Record<Frequency, string> = { DAILY: 'day', WEEKLY: 'week', MONTHLY: 'month', YEARLY: 'year' }
const adverbs: Record<Frequency, string> = { DAILY: 'daily', WEEKLY: 'weekly', MONTHLY: 'monthly', YEARLY: 'yearly' }
const ordinals = ['', '1st', '2nd', '3rd', '4th']

export class RuleError extends Error {}

/** 0 = Sunday, from a 'YYYY-MM-DD...' date. */
export function weekday(date: string) {
  return Temporal.PlainDate.from(date.slice(0, 10)).dayOfWeek % 7
}

/** Which week of the month a date falls in (1-5), and whether it is the last one. */
export function weekOfMonth(date: string) {
  const day = Temporal.PlainDate.from(date.slice(0, 10))
  return { nth: Math.ceil(day.day / 7), last: day.day + 7 > day.daysInMonth }
}

export function defaultRepeat(frequency: Frequency, startDate: string): Repeat {
  return { frequency, interval: 1, days: [weekday(startDate)], monthly: 'day' }
}

/**
 * Validates a rule and returns its canonical text, or null for "does not repeat".
 * Throws RuleError for anything outside the supported subset.
 */
export function normalizeRule(rule: string | null | undefined): string | null {
  const text = rule?.trim().toUpperCase()
  if (!text) return null
  const parts = new Map<string, string>()
  for (const part of text.split(';')) {
    const [key, value, extra] = part.split('=')
    if (!key || !value || extra !== undefined || parts.has(key)) throw new RuleError('This repeat rule is not supported.')
    parts.set(key, value)
  }
  const frequency = parts.get('FREQ') as Frequency | undefined
  if (!frequency || !frequencies.includes(frequency)) throw new RuleError('Choose how often the event repeats.')
  const intervalText = parts.get('INTERVAL') ?? '1'
  const interval = /^\d{1,2}$/.test(intervalText) ? Number(intervalText) : 0
  if (interval < 1 || interval > 99) throw new RuleError('Repeat every 1 to 99 days, weeks, months or years.')
  for (const key of parts.keys()) {
    if (!['FREQ', 'INTERVAL', 'BYDAY', 'WKST'].includes(key)) throw new RuleError('This repeat rule is not supported.')
  }
  const wkst = parts.get('WKST')
  if (wkst && (wkst !== 'SU' || frequency !== 'WEEKLY')) throw new RuleError('This repeat rule is not supported.')

  const out = [`FREQ=${frequency}`]
  if (interval > 1) out.push(`INTERVAL=${interval}`)
  const byDay = parts.get('BYDAY')
  if (byDay) {
    if (frequency === 'WEEKLY') {
      const days = byDay.split(',').map((code) => dayCodes.indexOf(code as typeof dayCodes[number]))
      if (days.some((day) => day < 0) || new Set(days).size !== days.length) {
        throw new RuleError('Choose the days the event repeats on.')
      }
      out.push(`BYDAY=${[...days].sort((a, b) => a - b).map((day) => dayCodes[day]).join(',')}`)
    } else if (frequency === 'MONTHLY') {
      if (!/^(-1|[1-4])(SU|MO|TU|WE|TH|FR|SA)$/.test(byDay)) throw new RuleError('Choose which day of the month to repeat on.')
      out.push(`BYDAY=${byDay}`)
    } else {
      throw new RuleError('This repeat rule is not supported.')
    }
  }
  // Every-other-week counting starts on Sunday, like the rest of HomeHQ.
  if (frequency === 'WEEKLY' && interval > 1) out.push('WKST=SU')
  return out.join(';')
}

/** Reads a stored rule into form state, using the series start for anything the rule leaves implicit. */
export function parseRule(rule: string | null | undefined, startDate: string): Repeat | null {
  const text = normalizeRule(rule)
  if (!text) return null
  const parts = new Map(text.split(';').map((part) => part.split('=') as [string, string]))
  const frequency = parts.get('FREQ') as Frequency
  const repeat = defaultRepeat(frequency, startDate)
  repeat.interval = Number(parts.get('INTERVAL') ?? 1)
  const byDay = parts.get('BYDAY')
  if (byDay && frequency === 'WEEKLY') repeat.days = byDay.split(',').map((code) => dayCodes.indexOf(code as typeof dayCodes[number]))
  if (byDay && frequency === 'MONTHLY') repeat.monthly = byDay.startsWith('-1') ? 'last' : 'nth'
  return repeat
}

/** Monthly modes that make sense for this start date. */
export function monthlyModes(startDate: string): MonthlyMode[] {
  const { nth, last } = weekOfMonth(startDate)
  return [ 'day', ...(nth <= 4 ? ['nth' as const] : []), ...(last ? ['last' as const] : []) ]
}

/** Builds the canonical rule text for form state anchored on a start date. */
export function buildRule(repeat: Repeat, startDate: string): string {
  const parts = [`FREQ=${repeat.frequency}`]
  if (repeat.interval > 1) parts.push(`INTERVAL=${repeat.interval}`)
  const startDay = weekday(startDate)
  if (repeat.frequency === 'WEEKLY') {
    const days = repeat.days.length ? repeat.days : [startDay]
    if (!(days.length === 1 && days[0] === startDay)) parts.push(`BYDAY=${days.map((day) => dayCodes[day]).join(',')}`)
  }
  if (repeat.frequency === 'MONTHLY' && repeat.monthly !== 'day') {
    const modes = monthlyModes(startDate)
    const mode = modes.includes(repeat.monthly) ? repeat.monthly : modes.includes('nth') ? 'nth' : 'last'
    parts.push(`BYDAY=${mode === 'last' ? -1 : weekOfMonth(startDate).nth}${dayCodes[startDay]}`)
  }
  return normalizeRule(parts.join(';')) as string
}

export function monthlyLabel(mode: MonthlyMode, startDate: string) {
  const day = Temporal.PlainDate.from(startDate.slice(0, 10))
  if (mode === 'day') return `On day ${day.day}`
  const name = dayNames[weekday(startDate)]
  return mode === 'last' ? `On the last ${name}` : `On the ${ordinals[weekOfMonth(startDate).nth]} ${name}`
}

function list(items: string[]) {
  return items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
}

function shortDate(date: string, withYear: boolean) {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short', day: 'numeric', ...(withYear ? { year: 'numeric' } : {}), timeZone: 'UTC',
  }).format(new Date(`${date.slice(0, 10)}T00:00:00Z`))
}

/** Short label for the Repeat row, such as "Every 2 weeks". */
export function repeatLabel(repeat: Repeat | null) {
  if (!repeat) return 'None'
  if (repeat.interval === 1) return adverbs[repeat.frequency][0].toUpperCase() + adverbs[repeat.frequency].slice(1)
  return `Every ${repeat.interval} ${units[repeat.frequency]}s`
}

/** Plain sentence such as "Repeats every 2 weeks on Sat until Jun 12, 2027". */
export function repeatSummary(repeat: Repeat | null, startDate: string, until: string | null) {
  if (!repeat) return 'Does not repeat'
  let text = repeat.interval === 1
    ? `Repeats ${adverbs[repeat.frequency]}`
    : `Repeats every ${repeat.interval} ${units[repeat.frequency]}s`
  if (repeat.frequency === 'WEEKLY') {
    const days = repeat.days.length ? repeat.days : [weekday(startDate)]
    text += ` on ${list([...days].sort((a, b) => a - b).map((day) => shortDays[day]))}`
  }
  if (repeat.frequency === 'MONTHLY') {
    const modes = monthlyModes(startDate)
    const mode = modes.includes(repeat.monthly) ? repeat.monthly : 'nth'
    text += ` ${monthlyLabel(mode, startDate).replace(/^On/, 'on')}`
  }
  if (repeat.frequency === 'YEARLY') text += ` on ${shortDate(startDate, false)}`
  if (until) text += ` until ${shortDate(until, true)}`
  return text
}

/** Stored stop (first excluded wall-clock start) for an inclusive last day. */
export function stopFromUntil(until: string) {
  return `${Temporal.PlainDate.from(until).add({ days: 1 })}T00:00:00`
}

/** Inclusive last day for a stored stop, given the series start time. */
export function untilFromStop(stop: string | null, startWall: string) {
  if (!stop) return null
  const stopDate = stop.slice(0, 10)
  const stopTime = Temporal.PlainDateTime.from(stop).toPlainTime()
  const startTime = Temporal.PlainDateTime.from(startWall).toPlainTime()
  return Temporal.PlainTime.compare(stopTime, startTime) > 0
    ? stopDate
    : Temporal.PlainDate.from(stopDate).subtract({ days: 1 }).toString()
}

/** A wall-clock value as a "floating" Date, which is how rrule is driven here. */
export function floatingDate(wallTime: string) {
  return new Date(`${Temporal.PlainDateTime.from(wallTime).toString({ smallestUnit: 'second' })}Z`)
}

/** Whether a rule anchored at startWall produces a start exactly at occurrenceWall. */
export function ruleOccursAt(rule: string, startWall: string, occurrenceWall: string) {
  const at = floatingDate(occurrenceWall)
  const recurrence = new RRule({ ...RRule.parseString(rule), dtstart: floatingDate(startWall) })
  return recurrence.between(at, at, true).length > 0
}
