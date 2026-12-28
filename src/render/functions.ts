// The A2UI basic functions, run on the page: text templates, numbers, dates, logic and simple checks.
// Everything formats in the reader's language, like the rest of the screen. A `regex` from the
// model never runs here: one bad pattern can freeze the tab (the server check refuses it).

/** A value that may hold bindings ({"@path"}) and calls ({"@call"}). */
export type Json = any

/** Characters of a path or function name in a template. */
const NAME = /[\p{XID_Continue}/.~-]/u
const NUMBER = /[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/iy

/** "On ${formatDate(value: date, format: 'MMM d')}" as its parts: text, bindings and calls. */
export function parseTemplate(text: string): Json[] {
  const parts: Json[] = []
  let at = 0
  const space = () => {
    while (/\s/.test(text[at] ?? '')) at++
  }
  const expect = (c: string) => {
    space()
    if (text[at++] !== c) throw new Error(`expected "${c}" in ${text.slice(0, 80)}`)
  }
  const word = (allowed: RegExp) => {
    const from = at
    while (at < text.length && allowed.test(text[at]!)) at++
    return text.slice(from, at)
  }
  const quoted = (quote: string) => {
    let out = ''
    for (at++; text[at] !== quote; at++) {
      if (at >= text.length) throw new Error(`a text is never closed in ${text.slice(0, 80)}`)
      const escaped = text[at] === '\\' ? text[++at] : undefined
      out += escaped === 'n' ? '\n' : (escaped ?? text[at])
    }
    at++
    return out
  }
  const value = (): Json => {
    space()
    if (text.startsWith('${', at)) {
      at += 2
      const inner = value()
      expect('}')
      return inner
    }
    const c = text[at]
    if (c === "'" || c === '"') return quoted(c)
    NUMBER.lastIndex = at
    const number = NUMBER.exec(text)
    if (number) {
      at += number[0].length
      return Number(number[0])
    }
    const name = c === '@' ? (at++, `@${word(/\w/)}`) : word(NAME)
    space()
    if (text[at] !== '(')
      return name === 'true' || name === 'false'
        ? name === 'true'
        : name === 'null' || !name
          ? null
          : { '@path': name }
    at++
    const args: Record<string, Json> = {}
    for (space(); text[at] !== ')'; space()) {
      const key = word(/\w/)
      expect(':')
      args[key] = value()
      space()
      if (text[at] === ',') at++
      else if (text[at] !== ')') throw new Error(`a call is never closed in ${text.slice(0, 80)}`)
    }
    at++
    return { '@call': name, args }
  }
  let plain = ''
  while (at < text.length) {
    if (text.startsWith('\\${', at)) {
      plain += '${'
      at += 3
    } else if (text.startsWith('${', at)) {
      if (plain) parts.push(plain)
      plain = ''
      parts.push(value())
    } else plain += text[at++]
  }
  if (plain) parts.push(plain)
  return parts
}

/** A value inside a text. */
export const asText = (v: unknown) =>
  v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v)

/** What counts as on: true, "true", a number that isn't 0, or a check that passed. */
export const isTrue = (v: any): boolean =>
  typeof v === 'object'
    ? v?.valid === true
    : typeof v === 'string'
      ? v.toLowerCase() === 'true'
      : !!v

// Formatters are slow to make and a table asks for thousands.
const made = new Map<string, unknown>()
const once = <T>(key: string, make: () => T): T => {
  if (!made.has(key)) made.set(key, make())
  return made.get(key) as T
}
const number = (options: Intl.NumberFormatOptions) =>
  once(`n${JSON.stringify(options)}`, () => new Intl.NumberFormat(undefined, options))
const dateName = (options: Intl.DateTimeFormatOptions) =>
  once(
    `d${JSON.stringify(options)}`,
    () => new Intl.DateTimeFormat(undefined, { ...options, timeZone: 'UTC' }),
  )
const decimals = (n: unknown) =>
  n == null ? {} : { minimumFractionDigits: Number(n), maximumFractionDigits: Number(n) }
const pad = (n: number) => String(n).padStart(2, '0')

// Quoted text, then the date fields as models write them: "ddd" and "YYYY" (Moment's) work too.
const FIELDS = /'([^']*)'|[yY]+|M{1,4}|E+|d+|D{1,2}|HH?|hh?|mm|ss|a/g

function formatDate(value: unknown, format: string) {
  const text = String(value ?? '')
  const zone = /([+-])(\d{2}):?(\d{2})$/.exec(text.slice(10))
  const ms = Date.parse(zone || /Z$/i.test(text) ? text : text.length > 10 ? `${text}Z` : text)
  if (Number.isNaN(ms)) return ''
  if (format === 'ISO') return new Date(ms).toISOString()
  // The day and hour as written, not moved to another time zone.
  const shift = zone ? Number(`${zone[1]}1`) * (Number(zone[2]) * 60 + Number(zone[3])) : 0
  const d = new Date(ms + shift * 60_000)
  const hour = d.getUTCHours()
  return format.replace(FIELDS, (field, quoted) => {
    if (quoted !== undefined) return quoted
    const long = field.length > 1
    const two = (n: number) => (long ? pad(n) : String(n))
    switch (field[0]) {
      case 'y':
      case 'Y':
        return String(d.getUTCFullYear()).slice(field.length === 2 ? -2 : 0)
      case 'M':
        return field.length > 2
          ? dateName({ month: field.length > 3 ? 'long' : 'short' }).format(d)
          : two(d.getUTCMonth() + 1)
      case 'E':
        return dateName({ weekday: field.length > 3 ? 'long' : 'short' }).format(d)
      case 'd':
        return field.length > 2
          ? dateName({ weekday: field.length > 3 ? 'long' : 'short' }).format(d)
          : two(d.getUTCDate())
      case 'D':
        return two(d.getUTCDate())
      case 'H':
        return two(hour)
      case 'h':
        return two(hour % 12 || 12)
      case 'm':
        return pad(d.getUTCMinutes())
      case 's':
        return pad(d.getUTCSeconds())
      default:
        return hour < 12 ? 'AM' : 'PM'
    }
  })
}

const outside = (n: number, { min, max }: { min?: number; max?: number }) =>
  Number.isNaN(n) || (min != null && n < min) || (max != null && n > max)

/** By name; arguments arrive resolved. A check gives {valid}. */
export const BASIC_FUNCTIONS: Record<string, (args: any) => unknown> = {
  formatNumber: (a) =>
    a.value == null || Number.isNaN(Number(a.value))
      ? ''
      : number({ ...decimals(a.decimals), useGrouping: a.grouping ?? true }).format(a.value),
  formatCurrency: (a) =>
    a.value == null || Number.isNaN(Number(a.value))
      ? ''
      : number({
          style: 'currency',
          currency: String(a.currency || 'USD'),
          ...decimals(a.decimals ?? 2),
          useGrouping: a.grouping ?? true,
        }).format(a.value),
  formatDate: (a) => formatDate(a.value, String(a.format ?? 'yyyy-MM-dd')),
  pluralize: (a) => {
    const n = Number(a.value)
    const rule = once('p', () => new Intl.PluralRules(undefined)).select(n)
    return asText([a.zero, a.one, a.two][n] ?? a[rule] ?? a.other)
  },
  and: (a) => a.values.every(isTrue),
  or: (a) => a.values.some(isTrue),
  not: (a) => !isTrue(a.value),
  required: ({ value: v }) => ({
    valid: !(v == null || v === '' || (Array.isArray(v) && !v.length)),
  }),
  length: (a) => ({ valid: !outside([...String(a.value ?? '')].length, a) }),
  numeric: (a) => ({ valid: !outside(Number(a.value), a) }),
  email: (a) => ({
    valid: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(a.value ?? '').slice(0, 321)),
  }),
  openUrl(a) {
    const url = new URL(String(a.url), location.href)
    if (/^(https?|mailto|tel):$/.test(url.protocol))
      window.open(url.href, '_blank', 'noopener,noreferrer')
  },
}
