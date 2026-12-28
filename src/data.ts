// Serving screen queries: an app reads the rows the signed-in person may see (its own permission
// checks), then queryRows filters, groups and sorts them. describeData tells the model the shape.
import type { Query } from './ids'

export type Row = Record<string, unknown>
/** One data source: what it holds, its fields and their kinds, and the rows this person may see. */
export interface Source {
  doc: string
  /** Kinds the model reads: text, number, date, boolean, or your own word (money, percent). */
  fields: Record<string, string>
  rows: readonly Row[]
}

/** The most rows one query gives a screen: a long table draws only the ones in sight. */
const MAX_ROWS = 5000
const iso = (d: Date) => d.toISOString().slice(0, 10)

/** What the model may know about the sources: names, fields, counts, the values of short lists (for filters), date ranges. Never rows. */
export function describeData(sources: Record<string, Source>): string {
  return Object.entries(sources)
    .map(([name, s]) => {
      const fields = Object.entries(s.fields).map(([f, t]) => {
        const values = t === 'text' ? [...new Set(s.rows.map((r) => r[f]))] : []
        return values.length && values.length <= 8
          ? `${f} (${values.map((v) => `'${v}'`).join(' | ')})`
          : `${f} (${t})`
      })
      const dates = Object.entries(s.fields)
        .filter(([, t]) => t === 'date')
        .map(([f]) => {
          const v = s.rows.map((r) => String(r[f])).sort()
          return `${f} from ${v[0]} to ${v.at(-1)}`
        })
      return `- ${name}: ${s.doc} ${s.rows.length} rows. Fields: ${fields.join(', ')}.${dates.length ? ` Dates: ${dates.join('; ')}.` : ''}`
    })
    .join('\n')
}

const DAY = /^\d{4}-\d{2}-\d{2}/
/** The day, week (its Monday), month or year a date falls in; null when it isn't a date. */
const bucket = (value: unknown, unit: string) => {
  const d = String(value ?? '').slice(0, 10)
  const t = DAY.test(d) ? new Date(`${d}T00:00:00Z`) : null
  if (!t || Number.isNaN(t.getTime())) return null
  if (unit === 'year') return d.slice(0, 4)
  if (unit === 'month') return d.slice(0, 7)
  if (unit === 'week') {
    t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7))
    return iso(t)
  }
  return d
}

/** Compared with a plain day, a date with a time is its day: "by the 28th" holds all of the 28th. */
const beside = (v: unknown, want: unknown) =>
  typeof v === 'string' &&
  v.length > 10 &&
  typeof want === 'string' &&
  want.length === 10 &&
  DAY.test(want) &&
  DAY.test(v)
    ? v.slice(0, 10)
    : v
/** The same value, however it was written: a missing field is null, and "5" from a control is 5. */
const same = (v: unknown, want: unknown) =>
  v == null || want == null ? v == want : String(beside(v, want)) === String(want)

/** Whether a row passes every filter. */
export const matches = (row: Row, where: Record<string, unknown> = {}) =>
  Object.entries(where).every(([field, want]) => {
    if (want == null || want === '' || (Array.isArray(want) && !want.length)) return true
    const v = row[field]
    if (Array.isArray(want)) return want.some((x) => same(v, x))
    if (typeof want === 'object') {
      const w = want as Record<string, any>
      // Nothing is in no range; a range with no ends set filters nothing.
      if (v == null) return Object.values(w).every((x) => x == null || x === '')
      const is = (op: string, test: (a: any, b: any) => boolean) =>
        w[op] == null || w[op] === '' || test(beside(v, w[op]), w[op])
      return (
        is('gte', (a, b) => a >= b) &&
        is('lte', (a, b) => a <= b) &&
        is('gt', (a, b) => a > b) &&
        is('lt', (a, b) => a < b) &&
        is('contains', (_, b) => String(v).toLowerCase().includes(String(b).toLowerCase()))
      )
    }
    return same(v, want)
  })

// "Room 2" comes before "Room 10".
const text = /* @__PURE__ */ new Intl.Collator(undefined, { numeric: true })
/** Smallest first; the values of a field that lists them keep the list's order (low, medium, high). */
const order = (kind: string | readonly string[] | undefined) => (a: unknown, b: unknown) => {
  if (typeof a === 'number' && typeof b === 'number') return a - b
  if (Array.isArray(kind)) {
    const at = (v: unknown) => kind.indexOf(String(v)) + 1 || kind.length + 1
    if (at(a) !== at(b)) return at(a) - at(b)
  }
  return text.compare(String(a), String(b))
}

/**
 * Runs one query: filter, then group and measure, then sort and cap. Without groupBy, measures give one object.
 * @param fields The source's fields, for the order of their values.
 */
export function queryRows(
  all: readonly Row[],
  q: Query,
  fields: Record<string, string | readonly string[]> = {},
): unknown {
  let rows = all.filter((r) => matches(r, q.where as Record<string, unknown>))
  const groups = q.groupBy ? (Array.isArray(q.groupBy) ? q.groupBy : [q.groupBy]) : []
  if (q.measures?.length) {
    const keyOf = (r: Row) =>
      groups.map((g) => {
        const [f, unit] = g.split(':')
        return unit ? bucket(r[f!], unit) : r[f!]
      })
    const map = new Map<string, { key: unknown[]; rows: Row[] }>()
    for (const r of rows) {
      const key = keyOf(r)
      const k = JSON.stringify(key)
      ;(map.get(k) ?? map.set(k, { key, rows: [] }).get(k)!).rows.push(r)
    }
    const measure = (list: Row[], m: NonNullable<Query['measures']>[number]) => {
      if (m.op === 'count') return list.length
      // The first or last date: ISO dates sort as text.
      if (m.op === 'min' || m.op === 'max') {
        const dates = list.map((r) => r[m.field!]).filter((v) => /^\d{4}-\d\d/.test(String(v)))
        if (dates.length) return dates.sort().at(m.op === 'min' ? 0 : -1)
      }
      // An empty value is left out, not counted as 0.
      const nums = list
        .map((r) => r[m.field!])
        .filter((v) => v != null && v !== '')
        .map(Number)
        .filter(Number.isFinite)
      // Nothing sold is 0; there is no average or most of nothing.
      if (!nums.length) return m.op === 'sum' ? 0 : null
      if (m.op === 'min' || m.op === 'max')
        return nums.reduce((a, b) => (m.op === 'min' ? Math.min(a, b) : Math.max(a, b)))
      const total = nums.reduce((a, b) => a + b, 0)
      // A percent is a share of 1, so its cents are two places further on.
      const places = fields[m.field!] === 'percent' ? 1e4 : 100
      return Math.round((m.op === 'sum' ? total : total / nums.length) * places) / places
    }
    const out = [...map.values()].map(({ key, rows: list }) =>
      Object.fromEntries([
        ...groups.map((g, i) => [g.split(':')[0]!, key[i]]),
        ...q.measures!.map((m) => [m.as, measure(list, m)]),
      ]),
    )
    if (!groups.length)
      return out[0] ?? Object.fromEntries(q.measures.map((m) => [m.as, measure([], m)]))
    rows = out as Row[]
    if (!q.sort?.length && groups.length) {
      const by = groups[0]!.split(':')[0]!
      // Asked for by name ("A and B"), they keep that order.
      const asked = (q.where as Record<string, unknown> | undefined)?.[by]
      const place = (r: Row) => (Array.isArray(asked) ? asked.findIndex((x) => same(r[by], x)) : 0)
      const compare = order(fields[by])
      rows.sort(
        (a, b) =>
          place(a) - place(b) ||
          Number(a[by] == null) - Number(b[by] == null) ||
          compare(a[by], b[by]),
      )
    }
  }
  for (const s of [...(q.sort ?? [])].reverse()) {
    const compare = order(fields[s.field])
    rows = [...rows].sort((a, b) => {
      const x = a[s.field],
        y = b[s.field]
      // What has no value comes last, whichever way it is sorted.
      if (x == null || y == null) return Number(x == null) - Number(y == null)
      return s.dir === 'desc' ? -compare(x, y) : compare(x, y)
    })
  }
  return rows.slice(0, Math.min(q.limit ?? MAX_ROWS, MAX_ROWS))
}
