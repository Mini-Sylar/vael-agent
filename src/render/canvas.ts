// The Canvas's scales and axis ticks, as plain functions both builds share.
import { toNumber } from '../parts/functions'
import type { MarkExtent } from './keys'

export interface Tick {
  value: unknown
  /** px along the axis where the label sits. */
  at: number
  label: string
  /** The label names a cell (a day, a band) and sits in its middle; else it starts at its line. */
  center?: boolean
  /** px of the grid line, when there is one. */
  line?: number
  /** A month over narrow day numbers, on a row of its own. */
  group?: boolean
}

export interface Scales {
  /** A value's raw position: the start of its band. */
  x: (v: unknown) => number
  /** The cell a value falls in (a band, or a day on a day-by-day time axis): its edges and middle. */
  x0: (v: unknown) => number
  x1: (v: unknown) => number
  xc: (v: unknown) => number
  /** px back to a data value, in the data's own form (ISO date on time). */
  invertX: (px: number) => unknown
  /** The last cell a right edge at px still covers. */
  invertEnd: (px: number) => unknown
  band: number
  continuous: boolean
  /** Time drawn in whole days: a date fills its day, as on a calendar. */
  days: boolean
  /** A cell's width: a band, a day; 0 on a plain continuous axis. */
  cell: number
  /** px per day on time, so drags snap to whole days. */
  step: number | undefined
  width: number
  /** Top of a mark's row; with `mark`, its lane inside a shared band row. On linear, the value's px. */
  y: (v: unknown, index: number, mark?: object) => number
  yLinear: boolean
  rowHeight: number
  /** Height of each band row: its lanes × rowHeight. */
  bandHeights: number[]
  /** The plot's height: rows (with lanes) on band and row axes, fixed on linear. */
  plotHeight: number
  xTicks: Tick[]
  yTicks: Tick[]
  /** Band rows' names, filled from the marks when the Canvas gave none. */
  yNames: unknown[]
  /** Saturdays and Sundays on a day-by-day axis: [left, width] px. */
  weekends: [number, number][]
}

export interface CanvasProps {
  xType: string
  xDomain: unknown[]
  yType: string
  yDomain: unknown[]
  rowHeight: number
  height?: number
  xFormat?: string
}

const DAY = 864e5
const DATE = /^\d{4}-\d{2}(-\d{2})?/
const isDateString = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)
const floorDay = (n: number) => Math.floor(n / DAY) * DAY
const has = (v: unknown) => v != null && v !== ''
const isList = (v: unknown): v is unknown[] => Array.isArray(v) && v.length > 0

/** Each value once, in order; dates and numbers sorted. */
function names(values: unknown[]): unknown[] {
  const out = [...new Set(values.filter(has).map((v) => (typeof v === 'number' ? v : String(v))))]
  const ordered = out.every((v) => typeof v === 'number' || DATE.test(String(v)))
  return ordered
    ? out.sort((a, b) =>
        typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b)),
      )
    : out
}

/** A round step from lo to hi, about `count` of them. */
function niceStep(lo: number, hi: number, count: number) {
  const raw = (hi - lo) / Math.max(1, count)
  const mag = 10 ** Math.floor(Math.log10(raw || 1))
  return [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw
}

const numberLabel = (hi: number) =>
  new Intl.NumberFormat(undefined, {
    notation: Math.abs(hi) >= 10_000 ? 'compact' : 'standard',
    maximumFractionDigits: 1,
  })

/** A date pattern in the tokens people write (MMM d, EEE d, yyyy, HH:mm), through Intl. */
export function formatPattern(ms: number, pattern: string): string {
  const d = new Date(ms)
  const part = (o: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(undefined, { ...o, timeZone: 'UTC' }).format(d)
  return pattern.replace(/y{2,4}|M{1,4}|d{1,2}|E{1,4}|H{1,2}|m{2}/g, (t) => {
    if (t[0] === 'y') return t.length === 2 ? part({ year: '2-digit' }) : part({ year: 'numeric' })
    if (t[0] === 'M')
      return t.length >= 4
        ? part({ month: 'long' })
        : t.length === 3
          ? part({ month: 'short' })
          : String(d.getUTCMonth() + 1).padStart(t.length, '0')
    if (t[0] === 'd') return String(d.getUTCDate()).padStart(t.length, '0')
    if (t[0] === 'E') return part({ weekday: t.length >= 4 ? 'long' : 'short' })
    if (t[0] === 'H') return String(d.getUTCHours()).padStart(t.length, '0')
    return String(d.getUTCMinutes()).padStart(2, '0')
  })
}

export function makeScales(props: CanvasProps, w: number, marks: Map<object, MarkExtent>): Scales {
  const extents = [...marks.values()]
  const xValues = extents.flatMap((e) => [e.x, e.x2, ...(e.xs ?? [])])
  const yValues = extents.flatMap((e) => [e.y, e.y2, ...(e.ys ?? [])])
  const rh = props.rowHeight

  // x: the Canvas's domain, or one fitted to the marks when it gave none.
  let domain = isList(props.xDomain) ? props.xDomain : []
  if (!domain.length && props.xType === 'band') domain = names(xValues)
  const sample = domain[0] ?? xValues.find(has)
  let x: Scales['x']
  let x0: Scales['x0']
  let x1: Scales['x1']
  let invertX: Scales['invertX'] = () => null
  let invertEnd: Scales['invertEnd'] = () => null
  let band = 0
  let cell = 0
  let step: number | undefined
  let days = false
  let lo = 0
  let hi = 0
  if (props.xType === 'band') {
    band = cell = domain.length ? w / domain.length : w
    x = (v) =>
      Math.max(
        0,
        domain.findIndex((d) => String(d) === String(v)),
      ) * band
    x0 = x
    x1 = (v) => x(v) + band
  } else {
    const given = domain.map(toNumber).filter(Number.isFinite)
    const nums = (given.length >= 2 ? given : xValues.map(toNumber)).filter(Number.isFinite)
    lo = nums.length ? Math.min(...nums) : 0
    hi = nums.length ? Math.max(...nums) : 1
    // A day or more, or plain dates, is drawn day by day: a date is its whole day, the last one included.
    days =
      props.xType === 'time' &&
      (hi - lo >= DAY || (isDateString(sample) && String(sample).length <= 10))
    if (days) {
      lo = floorDay(lo)
      hi = floorDay(hi) + DAY
    } else if (props.xType === 'linear' && given.length < 2) {
      // Fitted to the data: from 0 for amounts, rounded up at the end.
      lo = Math.min(0, lo)
      const s = niceStep(lo, hi, 5)
      hi = Math.ceil(hi / s) * s || 1
    }
    const span = hi - lo || 1
    x = (v) => ((toNumber(v) - lo) / span) * w
    const asData = (n: number) => {
      if (props.xType !== 'time') return Math.round(n * 100) / 100
      const day = Math.round(n / DAY) * DAY
      return isDateString(sample) && String(sample).length <= 10
        ? new Date(day).toISOString().slice(0, 10)
        : new Date(day).toISOString()
    }
    invertX = (px) => asData(lo + (px / w) * span)
    if (props.xType === 'time') step = (DAY / span) * w
    if (days) {
      cell = step!
      x0 = (v) => x(floorDay(toNumber(v)))
      x1 = (v) => x0(v) + cell
      invertEnd = (px) => asData(lo + (px / w) * span - DAY)
    } else {
      x0 = x1 = x
      invertEnd = invertX
    }
  }
  const xc = (v: unknown) => (x0(v) + x1(v)) / 2

  // y.
  const yLinear = props.yType === 'linear'
  const yNames =
    props.yType === 'band' ? (isList(props.yDomain) ? props.yDomain : names(yValues)) : []
  let ylo = 0
  let yhi = 1
  const plotLinear = props.height ?? 220
  const yCount = Math.max(2, Math.floor(plotLinear / 48))
  if (yLinear) {
    const given = (isList(props.yDomain) ? props.yDomain : []).map(Number).filter(Number.isFinite)
    const nums = yValues.map(toNumber).filter(Number.isFinite)
    if (given.length >= 2) [ylo, yhi] = [given[0]!, given[1]!]
    else {
      ylo = Math.min(0, ...nums)
      yhi = Math.max(0, ...nums)
      const s = niceStep(ylo, yhi, yCount)
      yhi = Math.ceil(yhi / s) * s || 1
      ylo = Math.floor(ylo / s) * s
    }
  }

  // Band rows: greedy lanes per row, by start; a bar's end counts its outside label.
  const lane = new Map<object, number>()
  const lanesPer = yNames.map(() => 1)
  if (props.yType === 'band') {
    const rows = new Map<number, { mark: object; start: number; end: number }[]>()
    for (const [mark, e] of marks) {
      if (!e.lane) continue
      const row = yNames.findIndex((d) => String(d) === String(e.y))
      if (row < 0) continue
      const from = has(e.x) ? e.x : e.x2
      const start = x0(from)
      const bar = has(e.x) && has(e.x2) ? x1(e.x2) : cell ? x1(from) : start + rh
      const label = (e.text?.length ?? 0) * 6.5 + 16
      const end = e.text && bar - start < label ? bar + label : bar
      ;(rows.get(row) ?? rows.set(row, []).get(row)!).push({ mark, start, end })
    }
    for (const [row, list] of rows) {
      const ends: number[] = []
      for (const m of list.sort((a, b) => a.start - b.start)) {
        let i = ends.findIndex((end) => end <= m.start + 2)
        if (i === -1) i = ends.push(0) - 1
        ends[i] = m.end
        lane.set(m.mark, i)
      }
      lanesPer[row] = Math.max(1, ends.length)
    }
  }
  const offsets = lanesPer.map((_, i) => lanesPer.slice(0, i).reduce((a, n) => a + n, 0) * rh)
  const y: Scales['y'] =
    props.yType === 'band'
      ? (v, _index, mark) => {
          const row = Math.max(
            0,
            yNames.findIndex((d) => String(d) === String(v)),
          )
          return (offsets[row] ?? 0) + (mark ? (lane.get(mark) ?? 0) : 0) * rh
        }
      : yLinear
        ? (v) => plotLinear - ((toNumber(v) - ylo) / (yhi - ylo || 1)) * plotLinear
        : (v, index) => (typeof v === 'number' ? v : index) * rh
  const bandHeights = lanesPer.map((n) => n * rh)
  // One row per item on a row axis: the highest index drawn sets the count.
  let rowsDrawn = 0
  for (const e of extents)
    if (e.lane) rowsDrawn = Math.max(rowsDrawn, (typeof e.y === 'number' ? e.y : e.index) + 1)
  const plotHeight = yLinear
    ? plotLinear
    : props.yType === 'band'
      ? bandHeights.reduce((a, n) => a + n, 0) || rh
      : Math.max(1, rowsDrawn) * rh

  const yTicks: Tick[] = []
  if (yLinear) {
    const s = niceStep(ylo, yhi, yCount)
    const fmt = numberLabel(yhi)
    for (let v = Math.ceil(ylo / s) * s; v <= yhi + s / 1e6; v += s)
      yTicks.push({ value: v, at: y(v, 0), label: fmt.format(Math.round(v * 1e6) / 1e6) })
  }

  const { ticks: xTicks, weekends } = axisTicks(
    props.xType,
    domain,
    lo,
    hi,
    w,
    days,
    cell,
    x,
    props.xFormat,
  )
  return {
    x,
    x0,
    x1,
    xc,
    invertX,
    invertEnd,
    band,
    continuous: props.xType !== 'band',
    days,
    cell,
    step,
    width: w,
    y,
    yLinear,
    rowHeight: rh,
    bandHeights,
    plotHeight,
    xTicks,
    yTicks,
    yNames,
    weekends,
  }
}

/** Labels along x: one per band, hour, day, week, month or year, as many as fit. */
function axisTicks(
  type: string,
  domain: unknown[],
  a: number,
  b: number,
  width: number,
  days: boolean,
  cell: number,
  x: (v: unknown) => number,
  pattern?: string,
): { ticks: Tick[]; weekends: [number, number][] } {
  const weekends: [number, number][] = []
  if (!width) return { ticks: [], weekends }
  if (type === 'band') {
    // Dates in a band read as dates; when crowded, every nth label shows.
    const dates = domain.length > 0 && domain.every((v) => DATE.test(String(v)))
    const years = new Set(domain.map((v) => String(v).slice(0, 4))).size > 1
    const fmt = new Intl.DateTimeFormat(undefined, {
      month: 'short',
      ...(String(domain[0] ?? '').length > 7 ? { day: 'numeric' } : years && { year: '2-digit' }),
      timeZone: 'UTC',
    })
    const every = Math.max(1, Math.ceil((domain.length * 56) / width))
    const out: Tick[] = []
    domain.forEach((v, i) => {
      if (i % every) return
      const ms = Date.parse(`${String(v).slice(0, 10).padEnd(10, '-01')}T00:00Z`)
      out.push({
        value: v,
        at: i * cell + cell / 2,
        label:
          dates || DATE.test(String(v))
            ? pattern
              ? formatPattern(ms, pattern)
              : fmt.format(ms)
            : String(v),
        center: true,
      })
    })
    return { ticks: out, weekends }
  }
  if (!Number.isFinite(a) || !Number.isFinite(b) || a === b) return { ticks: [], weekends }
  if (type === 'linear') {
    const s = niceStep(a, b, Math.max(2, Math.floor(width / 90)))
    const fmt = numberLabel(b)
    const out: Tick[] = []
    for (let v = Math.ceil(a / s) * s; v <= b + s / 1e6; v += s)
      out.push({
        value: v,
        at: x(v),
        line: x(v),
        label: fmt.format(Math.round(v * 1e6) / 1e6),
        center: true,
      })
    return { ticks: out, weekends }
  }
  // Time within a day: hours.
  if (!days) {
    const hours = (b - a) / 36e5
    const stepH = [1, 2, 3, 6, 12, 24].find((h) => width / (hours / h) >= 64) ?? 24
    const fmt = new Intl.DateTimeFormat(undefined, { hour: 'numeric', timeZone: 'UTC' })
    const out: Tick[] = []
    for (let t = Math.ceil(a / (stepH * 36e5)) * stepH * 36e5; t <= b; t += stepH * 36e5) {
      const at = x(t)
      if (at <= width - 32)
        out.push({
          value: t,
          at,
          line: at,
          label: pattern ? formatPattern(t, pattern) : fmt.format(t),
        })
    }
    return { ticks: out, weekends }
  }
  // Day by day: days when they fit, else weeks, months or years.
  const count = (b - a) / DAY
  // Days show their number alone (the month on the first and on each 1st), so 28 px is enough.
  const fits = (n: number) => width / n >= 56
  const unit =
    width / count >= 28
      ? 'day'
      : // A month or two in little room: every second or third week still says more than one month.
        fits(count / 7) || count < 90
        ? 'week'
        : fits(count / 30)
          ? 'month'
          : 'year'
  if (unit === 'day' && cell >= 12)
    for (let t = a; t < b; t += DAY) {
      const wd = new Date(t).getUTCDay()
      if (wd === 0 || wd === 6) weekends.push([x(t), cell])
    }
  const fmt = new Intl.DateTimeFormat(undefined, {
    ...(unit === 'year'
      ? { year: 'numeric' }
      : unit === 'month'
        ? { month: 'short', ...(count > 330 && { year: '2-digit' }) }
        : { month: 'short', day: 'numeric' }),
    timeZone: 'UTC',
  })
  const dayOnly = new Intl.DateTimeFormat(undefined, { day: 'numeric', timeZone: 'UTC' })
  const weekday = new Intl.DateTimeFormat(undefined, { weekday: 'short', timeZone: 'UTC' })
  // Narrow days put the month on its own row above the numbers.
  const grouped = unit === 'day' && cell < 48
  const monthName = new Intl.DateTimeFormat(undefined, { month: 'long', timeZone: 'UTC' })
  const dayLabel = (d: Date, first: boolean) =>
    !grouped && (first || d.getUTCDate() === 1)
      ? fmt.format(d)
      : cell >= 64
        ? `${weekday.format(d)} ${dayOnly.format(d)}`
        : dayOnly.format(d)
  const per = { day: 1, week: 7, month: 30, year: 365 }[unit]
  const every = unit === 'day' ? 1 : Math.max(1, Math.ceil(((count / per) * 56) / width))
  let i = 0
  const out: Tick[] = []
  const d = new Date(a)
  if (unit === 'week') d.setUTCDate(d.getUTCDate() + ((8 - d.getUTCDay()) % 7))
  if (unit === 'month' && d.getUTCDate() !== 1) d.setUTCMonth(d.getUTCMonth() + 1, 1)
  if (unit === 'year' && (d.getUTCMonth() || d.getUTCDate() !== 1))
    d.setUTCFullYear(d.getUTCFullYear() + 1, 0, 1)
  while (d.getTime() < b) {
    const t = d.getTime()
    const at = x(t)
    // A day's label sits in its cell; a week's, month's or year's starts at its line, if it fits.
    if (i++ % every === 0 && (unit === 'day' || at <= width - 48))
      out.push({
        value: t,
        at: unit === 'day' ? at + cell / 2 : at,
        line: at,
        label: pattern
          ? formatPattern(t, pattern)
          : unit === 'day'
            ? dayLabel(d, t === a)
            : fmt.format(t),
        center: unit === 'day',
      })
    if (grouped && (t === a || d.getUTCDate() === 1))
      out.push({ value: `m${t}`, at, label: monthName.format(d), group: true })
    if (unit === 'day') d.setUTCDate(d.getUTCDate() + 1)
    else if (unit === 'week') d.setUTCDate(d.getUTCDate() + 7)
    else if (unit === 'month') d.setUTCMonth(d.getUTCMonth() + 1)
    else d.setUTCFullYear(d.getUTCFullYear() + 1)
  }
  return { ticks: out, weekends }
}

const TONES = new Set(['success', 'warning', 'danger', 'info'])
/** A tone's colour. Marks default to the Canvas's accent: the brand, or blue when the brand is grey. */
export const toneVar = (tone?: string) =>
  tone === 'neutral'
    ? 'var(--ui-text-muted)'
    : tone === 'primary'
      ? 'var(--a2-accent)'
      : TONES.has(tone ?? '')
        ? `var(--ui-${tone})`
        : /^series[1-8]$/.test(tone ?? '')
          ? `var(--a2-${tone})`
          : 'var(--a2-accent)'
