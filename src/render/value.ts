// How one value from the data reads on screen: a table cell, a fact, a compared value all agree.
import { isCode, words } from './text'

export type Tone = 'muted' | 'success' | 'warning' | 'danger' | 'info'
export interface Reading {
  kind: 'empty' | 'text' | 'number' | 'date' | 'tag'
  text: string
  tone?: Tone
}
/** What a value means when its type can't say: money, a share, a person. */
export interface Format {
  format?: string
  currency?: string
  /** Decimals a number shows, so a column lines up. */
  digits?: number
}

const TONES: [RegExp, Tone][] = [
  [
    /^(done|complete|completed|closed|resolved|solved|paid|active|approved|shipped|delivered)$/,
    'success',
  ],
  [/^(blocked|overdue|late|failed|urgent|critical|cancelled|canceled|rejected|lost)$/, 'danger'],
  [/^(high|pending|waiting|review|in_review|on_hold|at_risk|due)$/, 'warning'],
  [/^(in_progress|doing|started|open|opened|new|scheduled|created|booked)$/, 'info'],
]
/** The tone a status code carries: "done" is a success, "blocked" a danger. */
export const toneOf = (code: string): Tone =>
  TONES.find(([re]) => re.test(code.toLowerCase().replace(/-/g, '_')))?.[1] ?? 'muted'

const DATE = /^\d{4}-\d{2}-\d{2}(T[\d:.]+(Z|[+-][\d:]+)?)?$/
export const isDate = (v: unknown): v is string =>
  typeof v === 'string' && DATE.test(v) && !Number.isNaN(Date.parse(v))
/** A date with a time of day that isn't midnight. */
export const hasTime = (v: unknown): v is string => {
  if (!isDate(v) || v.length === 10) return false
  const d = new Date(v)
  return !!(d.getHours() || d.getMinutes())
}

const DAY = 864e5
/** A date's calendar day as a whole number, so days subtract; a time counts in the reader's zone. */
export function dayOf(v: string): number {
  if (v.length === 10) return Date.parse(`${v}T00:00Z`) / DAY
  const d = new Date(v)
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY
}
export const today = () => {
  const d = new Date()
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY
}
/** A day number, written with the given parts, in the reader's language. */
export const dayText = (day: number, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(undefined, { ...options, timeZone: 'UTC' }).format(day * DAY)
export const isoDay = (day: number) => new Date(day * DAY).toISOString().slice(0, 10)
/** "Dec 9", with the year once it isn't plain which one: another year, and not just around the corner. */
export const shortDay = (day: number) =>
  dayText(day, {
    month: 'short',
    day: 'numeric',
    ...(new Date(day * DAY).getUTCFullYear() !== new Date().getFullYear() &&
      Math.abs(day - today()) > 180 && { year: 'numeric' }),
  })
export const timeText = (v: string) =>
  new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(Date.parse(v))
/** Its hours: "9:00 – 10:30 AM". */
export const timeRange = (from: string, to: string) =>
  new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).formatRange(
    Date.parse(from),
    Date.parse(to),
  )
/** A length of days: "3 days". */
export const daysText = (n: number) =>
  new Intl.NumberFormat(undefined, { style: 'unit', unit: 'day', unitDisplay: 'long' }).format(n)
/** A stretch of days by its dates: "Tue, Dec 29", "Jan 2 – 8". */
export function daysSpan(from: number, to: number): string {
  if (from === to) return dayText(from, { weekday: 'short', month: 'short', day: 'numeric' })
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).formatRange(from * DAY, to * DAY)
}
/** How far off a day is: "tomorrow", "in 5 days", "3 weeks ago". */
export function away(days: number): string {
  const n = Math.abs(days)
  const [size, unit] =
    n < 14 ? [1, 'day'] : n < 60 ? [7, 'week'] : n < 700 ? [30.44, 'month'] : [365.25, 'year']
  return new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' }).format(
    Math.round(days / (size as number)),
    unit as Intl.RelativeTimeFormatUnit,
  )
}

export function numberFormat({ format, currency, digits }: Format): Intl.NumberFormatOptions {
  if (format === 'currency')
    return {
      style: 'currency',
      currency: currency || 'USD',
      minimumFractionDigits: digits ?? 0,
      maximumFractionDigits: digits ?? 0,
    }
  if (format === 'percent') return { style: 'percent', maximumFractionDigits: 1 }
  return { minimumFractionDigits: digits, maximumFractionDigits: digits ?? 3 }
}

export function read(v: unknown, how: Format = {}): Reading {
  if (v == null || v === '') return { kind: 'empty', text: '—' }
  if (typeof v === 'boolean') return v ? { kind: 'text', text: '✓' } : { kind: 'empty', text: '—' }
  if (typeof v === 'number')
    return { kind: 'number', text: v.toLocaleString(undefined, numberFormat(how)) }
  const s = String(v)
  if (isDate(s))
    return {
      kind: 'date',
      text: hasTime(s) ? `${shortDay(dayOf(s))}, ${timeText(s)}` : shortDay(dayOf(s)),
    }
  // A lowercase code is a status or a level: a Tag in words.
  if (isCode(s) && how.format !== 'text' && how.format !== 'person')
    return { kind: 'tag', tone: toneOf(s), text: words(s) }
  return { kind: 'text', text: s }
}
