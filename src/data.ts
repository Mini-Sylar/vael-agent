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

const bucket = (value: unknown, unit: string) => {
  const d = String(value ?? '')
  if (unit === 'year') return d.slice(0, 4)
  if (unit === 'month') return d.slice(0, 7)
  if (unit === 'week') {
    const t = new Date(`${d}T00:00:00Z`)
    t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7))
    return iso(t)
  }
  return d.slice(0, 10)
}

const matches = (row: Row, where: Record<string, unknown> = {}) =>
  Object.entries(where).every(([field, want]) => {
    if (want === null || want === undefined || want === '' || (Array.isArray(want) && !want.length))
      return true
    const v = row[field]
    if (Array.isArray(want)) return want.includes(v)
    if (typeof want === 'object') {
      const w = want as Record<string, unknown>
      return (
        (w.gte == null || (v as any) >= (w.gte as any)) &&
        (w.lte == null || (v as any) <= (w.lte as any)) &&
        (w.gt == null || (v as any) > (w.gt as any)) &&
        (w.lt == null || (v as any) < (w.lt as any)) &&
        (w.contains == null || String(v).toLowerCase().includes(String(w.contains).toLowerCase()))
      )
    }
    return v === want
  })

/** Runs one query: filter, then group and measure, then sort and cap. Without groupBy, measures give one object. */
export function queryRows(all: readonly Row[], q: Query): unknown {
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
      const nums = list.map((r) => Number(r[m.field!])).filter((n) => Number.isFinite(n))
      if (!nums.length) return null
      if (m.op === 'sum') return Math.round(nums.reduce((a, b) => a + b, 0) * 100) / 100
      if (m.op === 'avg')
        return Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 100) / 100
      return m.op === 'min' ? Math.min(...nums) : Math.max(...nums)
    }
    const out = [...map.values()].map(({ key, rows: list }) =>
      Object.fromEntries([
        ...groups.map((g, i) => [g.split(':')[0]!, key[i]]),
        ...q.measures!.map((m) => [m.as, measure(list, m)]),
      ]),
    )
    if (!groups.length)
      return (
        out[0] ?? Object.fromEntries(q.measures.map((m) => [m.as, m.op === 'count' ? 0 : null]))
      )
    rows = out as Row[]
    if (!q.sort?.length && groups.length) {
      const by = groups[0]!.split(':')[0]!
      // Asked for by name ("A and B"), they keep that order.
      const asked = (q.where as Record<string, unknown> | undefined)?.[by]
      const place = (r: Row) => (Array.isArray(asked) ? asked.indexOf(r[by]) : 0)
      rows.sort((a, b) => place(a) - place(b) || String(a[by]).localeCompare(String(b[by])))
    }
  }
  for (const s of [...(q.sort ?? [])].reverse())
    rows = [...rows].sort((a, b) => {
      const x = a[s.field],
        y = b[s.field]
      const c =
        typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))
      return s.dir === 'desc' ? -c : c
    })
  return rows.slice(0, Math.min(q.limit ?? 500, 500))
}
