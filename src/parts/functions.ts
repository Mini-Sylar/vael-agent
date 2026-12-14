// What the catalog functions in ./schema do. Arguments arrive resolved (bindings read, nested calls run).
type Row = Record<string, unknown>

const DAY = 864e5
const DATE = /^\d{4}-\d{2}-\d{2}/
/** A date string or a number, as a number: dates in ms. */
export const toNumber = (v: unknown) =>
  // No value is no number: Number(null) is 0, which drew bars from 1970.
  v == null || v === '' || typeof v === 'boolean'
    ? NaN
    : typeof v === 'string' && DATE.test(v)
      ? Date.parse(v)
      : Number(v)
/** ms back to the form the data used: a date if the data had dates. */
const asDate = (ms: number, like: unknown) =>
  typeof like === 'string' && like.length <= 10
    ? new Date(ms).toISOString().slice(0, 10)
    : new Date(ms).toISOString()

const rows = (v: unknown): Row[] => (Array.isArray(v) ? (v as Row[]) : [])
const matches = (row: Row, where: unknown) =>
  !where ||
  typeof where !== 'object' ||
  Object.entries(where as Row).every(([k, want]) =>
    want == null || want === ''
      ? true
      : Array.isArray(want)
        ? want.includes(row[k])
        : String(row[k]) === String(want),
  )

/** The data model of the component that ran the function: setValue writes through it. */
export interface PartContext {
  set(path: string, value: unknown): void
}

export const PART_IMPLEMENTATIONS: Record<string, (args: any, context: PartContext) => unknown> = {
  span({ of, fields, pad = 0 }: { of: unknown; fields: string[]; pad?: number }) {
    let lo = Infinity
    let hi = -Infinity
    let sample: unknown
    for (const r of rows(of))
      for (const f of fields) {
        const n = toNumber(r[f])
        if (!Number.isFinite(n)) continue
        sample ??= r[f]
        lo = Math.min(lo, n)
        hi = Math.max(hi, n)
      }
    if (!Number.isFinite(lo)) return []
    const isDate = typeof sample === 'string' && DATE.test(sample)
    const p = isDate ? pad * DAY : pad
    return isDate ? [asDate(lo - p, sample), asDate(hi + p, sample)] : [lo - p, hi + p]
  },
  pluck({ of, field }: { of: unknown; field: string }) {
    const values = [
      ...new Set(
        rows(of)
          .map((r) => r[field])
          .filter((v) => v != null),
      ),
    ]
    // Dates and numbers in order (weeks across a heatmap); names as they come.
    const ordered = values.every(
      (v) => typeof v === 'number' || (typeof v === 'string' && DATE.test(v)),
    )
    return ordered ? values.sort((a, b) => toNumber(a) - toNumber(b)) : values
  },
  filter: ({ of, where }: { of: unknown; where?: unknown }) =>
    rows(of).filter((r) => matches(r, where)),
  join({ of, field, limit = 3 }: { of: unknown; field: string; limit?: number }) {
    const values = rows(of).map((r) => String(r[field] ?? ''))
    const shown = values.slice(0, limit)
    return values.length > limit
      ? [...shown, `+${values.length - limit} more`].join('\n')
      : shown.join('\n')
  },
  count: ({ of, where }: { of: unknown; where?: unknown }) =>
    rows(of).filter((r) => matches(r, where)).length,
  scale({ value, domain, range }: { value: unknown; domain: unknown[]; range: number[] }) {
    const [d0, d1] = (domain ?? []).map(toNumber)
    const [r0 = 0, r1 = 1] = range ?? []
    const v = toNumber(value)
    if (![d0, d1, v].every(Number.isFinite) || d0 === d1) return r0
    const t = Math.min(1, Math.max(0, (v - d0!) / (d1! - d0!)))
    return r0 + t * (r1 - r0)
  },
  setValue({ to, value }: { to: string; value: unknown }, context: PartContext) {
    if (typeof to === 'string' && to) context.set(to, value ?? null)
    return null
  },
  equals: ({ a, b }: { a: unknown; b: unknown }) => a != null && String(a) === String(b),
  addDays: ({ value, days }: { value: unknown; days: number }) =>
    asDate(toNumber(value) + Number(days) * DAY, value),
}
