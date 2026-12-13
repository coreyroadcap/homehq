import { Temporal } from '@js-temporal/polyfill'

/**
 * US federal holidays (5 U.S.C. 6103), computed from their rules so they never run out.
 * When a fixed-date holiday falls on a Saturday it is observed the Friday before, and on a Sunday the Monday after;
 * the observed day is listed as its own entry.
 */
export type Holiday = { date: string; name: string; observed: boolean }

type Rule = { name: string; month: number } & ({ day: number } | { weekday: number; nth: number })

// weekday: 1 = Monday … 7 = Sunday (Temporal). nth: 1-4, or -1 for the last one in the month.
const rules: Rule[] = [
  { name: "New Year's Day", month: 1, day: 1 },
  { name: 'Martin Luther King Jr. Day', month: 1, weekday: 1, nth: 3 },
  { name: "Presidents' Day", month: 2, weekday: 1, nth: 3 },
  { name: 'Memorial Day', month: 5, weekday: 1, nth: -1 },
  { name: 'Juneteenth', month: 6, day: 19 },
  { name: 'Independence Day', month: 7, day: 4 },
  { name: 'Labor Day', month: 9, weekday: 1, nth: 1 },
  { name: 'Columbus Day', month: 10, weekday: 1, nth: 2 },
  { name: 'Veterans Day', month: 11, day: 11 },
  { name: 'Thanksgiving', month: 11, weekday: 4, nth: 4 },
  { name: 'Christmas Day', month: 12, day: 25 },
]

function nthWeekday(year: number, month: number, weekday: number, nth: number) {
  if (nth > 0) {
    const first = Temporal.PlainDate.from({ year, month, day: 1 })
    return first.add({ days: (weekday - first.dayOfWeek + 7) % 7 + (nth - 1) * 7 })
  }
  const last = Temporal.PlainYearMonth.from({ year, month }).toPlainDate({ day: 1 }).add({ months: 1 }).subtract({ days: 1 })
  return last.subtract({ days: (last.dayOfWeek - weekday + 7) % 7 })
}

/** Every holiday and observed day whose date falls in the given calendar year. */
export function federalHolidays(year: number): Holiday[] {
  const holidays: Holiday[] = []
  // Include the next year too: New Year's Day on a Saturday is observed on Dec 31 of the year before.
  for (const ruleYear of [year, year + 1]) {
    for (const rule of rules) {
      const date = 'day' in rule
        ? Temporal.PlainDate.from({ year: ruleYear, month: rule.month, day: rule.day })
        : nthWeekday(ruleYear, rule.month, rule.weekday, rule.nth)
      holidays.push({ date: date.toString(), name: rule.name, observed: false })
      if ('day' in rule && date.dayOfWeek === 6) holidays.push({ date: date.subtract({ days: 1 }).toString(), name: rule.name, observed: true })
      if ('day' in rule && date.dayOfWeek === 7) holidays.push({ date: date.add({ days: 1 }).toString(), name: rule.name, observed: true })
    }
  }
  return holidays.filter(({ date }) => Number(date.slice(0, 4)) === year).sort((a, b) => a.date.localeCompare(b.date))
}

/** Holidays from `from` (inclusive) to `to` (exclusive), both YYYY-MM-DD. */
export function holidaysBetween(from: string, to: string): Holiday[] {
  const holidays: Holiday[] = []
  for (let year = Number(from.slice(0, 4)); year <= Number(to.slice(0, 4)); year++) holidays.push(...federalHolidays(year))
  return holidays.filter(({ date }) => from <= date && date < to)
}

export function holidayLabel(holiday: Holiday) {
  return holiday.observed ? `${holiday.name} (observed)` : holiday.name
}
