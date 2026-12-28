// What the ready-made views (Record, Agenda, Activity, Compare) show, worked out from plain rows
// and the names of their fields. Pure, so both builds draw the same thing and it can be checked alone.
import { columnDigits, words } from './text'
import {
  dayOf,
  hasTime,
  isDate,
  read,
  shortDay,
  timeRange,
  timeText,
  today,
  toneOf,
  type Format,
  type Reading,
  type Tone,
} from './value'

export type Item = Record<string, unknown>
export interface Field extends Format {
  field: string
  label?: string
  better?: string
}

const isItem = (v: unknown): v is Item => !!v && typeof v === 'object' && !Array.isArray(v)
export const itemsOf = (v: unknown): Item[] =>
  Array.isArray(v) ? v.slice(0, 500).filter(isItem) : isItem(v) ? [v] : []

/** A field of the item by name; text that names no field is shown as it is. */
export function pick(item: Item | undefined, name: string | undefined): unknown {
  if (!name) return undefined
  if (item && name in item) return item[name]
  // "assignedTo" on an item without one is a missing value, never its label.
  return /\s/.test(name) || /^[^a-z]/.test(name) ? name : undefined
}
export const textOf = (item: Item | undefined, name: string | undefined) => {
  const v = pick(item, name)
  return v == null || v === '' ? '' : read(v, { format: 'text' }).text
}
export const keyOf = (item: Item, i: number) => String(item.id ?? item.key ?? i)

/** "assignedTo" as "Assigned to". */
const labelOf = (field: string) =>
  words(field.replace(/([a-z\d])([A-Z])/g, (_, a: string, b: string) => `${a} ${b.toLowerCase()}`))
// A person's name drawn with a face even when the model didn't say it is one.
const PERSON =
  /^(assignee|owner|host|author|reviewer|lead|manager|creator|person|member|assigned_?to|created_?by|requested_?by|completed_?by)(_?name)?$/i
export const isPerson = (field = '') => PERSON.test(field)
/** The fields to show: the ones named, or all but ids and what the view already shows. */
export function fieldsOf(fields: unknown, items: Item[], shown: (string | undefined)[]): Field[] {
  const named = (Array.isArray(fields) ? fields : [])
    .map((f): Field | null =>
      typeof f === 'string' ? { field: f } : f && typeof f.field === 'string' ? f : null,
    )
    .filter((f) => !!f)
  const list = named.length
    ? named
    : Object.entries(items[0] ?? {})
        .filter(([k, v]) => !shown.includes(k) && !/(^id|Id|_id)$/.test(k) && typeof v !== 'object')
        .map(([field]): Field => ({ field }))
  return list.map((f) => ({
    ...f,
    label: f.label || labelOf(f.field),
    format: f.format ?? (isPerson(f.field) ? 'person' : undefined),
  }))
}

/* Record: each fact set by what it is. */

export interface Fact extends Field {
  value: unknown
  /** A date's distance from today. */
  day?: number
}
export function recordFacts(item: Item, fields: Field[]) {
  const figures: Fact[] = []
  const facts: Fact[] = []
  const notes: Fact[] = []
  for (const f of fields) {
    const value = item[f.field]
    const fact: Fact = { ...f, value, ...(isDate(value) && { day: dayOf(value) - today() }) }
    if (typeof value === 'number' && figures.length < 4) figures.push(fact)
    else if (typeof value === 'string' && value.length > 80) notes.push(fact)
    else facts.push(fact)
  }
  return { figures, facts, notes }
}
/** Where today falls between two dates: 0 before the first, 1 after the last. */
export function spanOf(start: unknown, end: unknown) {
  const from = isDate(start) ? dayOf(start) : null
  const to = isDate(end) ? dayOf(end) : null
  const first = from ?? to
  if (first == null) return null
  const last = to != null && to >= first ? to : first
  const now = today()
  return {
    first,
    last,
    // A date fills its day, so on the last day there is still a little left.
    done: now < first ? 0 : now > last ? 1 : (now - first + 0.5) / (last - first + 1),
    /** To its start while it is ahead, then to its end. */
    away: (now < first ? first : last) - now,
    started: now >= first,
  }
}

/* Agenda: days in order, the free stretches between them kept. */

export interface AgendaFields {
  date?: string
  end?: string
  title?: string
  description?: string
  status?: string
  person?: string
}
export interface AgendaRow {
  key: string
  item: Item
  title: string
  /** When (its hours, or the day a longer one ends), then where it belongs. */
  description: string
  status: unknown
  person: string
}
export interface AgendaDay {
  key: string
  /** null for items with no date, listed last. */
  day: number | null
  today: boolean
  past: boolean
  /** Its month is written: the first day, and each time the month turns. */
  month: boolean
  /** Free days before it. */
  free: number
  /** The first of them. */
  freeFrom: number
  rows: AgendaRow[]
}
export function agendaDays(items: Item[], f: AgendaFields): AgendaDay[] {
  const now = today()
  const byDay = new Map<number | null, { at: string; row: AgendaRow }[]>()
  // The last day anything starting on a day still runs: those days aren't free.
  const until = new Map<number, number>()
  items.forEach((item, i) => {
    const at = pick(item, f.date)
    const end = pick(item, f.end)
    const day = isDate(at) ? dayOf(at) : null
    const last = isDate(end) ? dayOf(end) : null
    const start = hasTime(at) ? timeText(at) : ''
    const when =
      day != null && last != null && last > day
        ? `${start ? `${start} ` : ''}– ${shortDay(last)}`
        : start && hasTime(end) && Date.parse(end) > Date.parse(at as string)
          ? timeRange(at as string, end)
          : start
    const row: AgendaRow = {
      key: keyOf(item, i),
      item,
      title: textOf(item, f.title),
      // Under the title, so on a narrow screen neither cuts the other short.
      description: [when, textOf(item, f.description)].filter(Boolean).join(' · '),
      status: pick(item, f.status),
      person: textOf(item, f.person),
    }
    const list = byDay.get(day) ?? []
    if (day != null) until.set(day, Math.max(until.get(day) ?? day, last ?? day))
    list.push({ at: String(at ?? ''), row })
    byDay.set(day, list)
  })
  const days = [...byDay.keys()].filter((d) => d != null).sort((a, b) => a - b)
  // Today is the reader's place in the list, so it shows with nothing on it too.
  if (days.length && days.at(-1)! >= now && !byDay.has(now)) {
    days.push(now)
    days.sort((a, b) => a - b)
  }
  let busy = -Infinity
  const out = days.map((day, i): AgendaDay => {
    const before = days[i - 1]
    const free = before == null ? 0 : Math.max(0, day - busy - 1)
    busy = Math.max(busy, until.get(day) ?? day)
    const month = (d: number) => new Date(d * 864e5).getUTCMonth()
    return {
      key: String(day),
      day,
      today: day === now,
      past: day < now,
      month: before == null || month(before) !== month(day),
      free,
      freeFrom: day - free,
      rows: (byDay.get(day) ?? []).sort((a, b) => a.at.localeCompare(b.at)).map((x) => x.row),
    }
  })
  const undated = byDay.get(null)
  if (undated)
    out.push({
      key: 'none',
      day: null,
      today: false,
      past: false,
      month: false,
      free: 0,
      freeFrom: 0,
      rows: undated.map((x) => x.row),
    })
  return out
}
/** A free stretch's height: longer reads longer, a month doesn't push the next day off screen. */
export const freeHeight = (days: number) => Math.round(Math.min(72, 16 + 12 * Math.log2(days + 1)))

/* Activity: what happened, newest first, runs of the same thing folded into one line. */

export interface ActivityFields {
  kind?: string
  date?: string
  title?: string
  person?: string
  before?: string
  after?: string
}
/** One kind of event, read from a date field: `completed` is when it was done. */
export interface EventSpec {
  date: string
  label?: string
  tone?: string
  person?: string
}
export interface Happening {
  key: string
  at: string
  item: Item
  title: string
  time: string
  before: unknown
  after: unknown
}
export interface Run {
  key: string
  label: string
  tone: Tone
  person: string
  list: Happening[]
}
export interface ActivityDay {
  key: string
  day: number
  runs: Run[]
}
export interface Activity {
  days: ActivityDay[]
  kinds: { label: string; tone: Tone; count: number }[]
  /** Events per day (or per week over a long stretch), oldest first, one count per kind. */
  pulse: { key: string; day: number; counts: number[]; total: number }[]
  peak: number
}
const TONE_NAMES: Tone[] = ['info', 'success', 'warning', 'danger', 'muted']

export function activityOf(items: Item[], f: ActivityFields, specs: unknown): Activity {
  const events = (Array.isArray(specs) ? specs : [])
    .map((e): EventSpec | null =>
      typeof e === 'string' ? { date: e } : e && typeof e.date === 'string' ? e : null,
    )
    .filter((e) => !!e)
  // A log has one date per row and says what happened in `kind`.
  const sources = events.length ? events : f.date ? [{ date: f.date } as EventSpec] : []
  const now = Date.now()
  const all: (Happening & { day: number; label: string; tone: Tone; person: string })[] = []
  items.forEach((item, i) => {
    for (const e of sources) {
      const at = item[e.date]
      // A date still ahead hasn't happened.
      if (!isDate(at) || (at.length === 10 ? dayOf(at) > today() : Date.parse(at) > now)) continue
      const kind = String((events.length ? null : pick(item, f.kind)) ?? e.date)
      const tone = e.tone as Tone
      all.push({
        key: `${keyOf(item, i)}-${e.date}`,
        at,
        day: dayOf(at),
        item,
        title: textOf(item, f.title),
        time: hasTime(at) ? timeText(at) : '',
        label: e.label || labelOf(kind),
        tone: TONE_NAMES.includes(tone) ? tone : toneOf(kind),
        person: textOf(item, e.person ?? f.person),
        before: pick(item, f.before),
        after: pick(item, f.after),
      })
    }
  })
  const kinds = new Map<string, { label: string; tone: Tone; count: number }>()
  for (const h of all) {
    const k = kinds.get(h.label) ?? { label: h.label, tone: h.tone, count: 0 }
    k.count++
    kinds.set(h.label, k)
  }
  const labels = [...kinds.keys()]
  // Days alone have no order within them, so the same thing done by the same person goes together.
  all.sort(
    (a, b) =>
      b.day - a.day ||
      (a.time && b.time ? b.at.localeCompare(a.at) : 0) ||
      labels.indexOf(a.label) - labels.indexOf(b.label) ||
      a.person.localeCompare(b.person),
  )
  const days: ActivityDay[] = []
  for (const h of all) {
    let d = days.at(-1)
    if (d?.day !== h.day) days.push((d = { key: String(h.day), day: h.day, runs: [] }))
    let run = d.runs.at(-1)
    if (!run || run.label !== h.label || run.person !== h.person)
      d.runs.push((run = { key: h.key, label: h.label, tone: h.tone, person: h.person, list: [] }))
    run.list.push(h)
  }
  return { days, kinds: [...kinds.values()], ...pulseOf(all, labels) }
}
function pulseOf(all: { day: number; label: string }[], labels: string[]) {
  if (all.length < 5) return { pulse: [], peak: 0 }
  const first = all.at(-1)!.day
  const last = today()
  // Seven weeks of days still reads; past that a bar is a week, ending today.
  const size = last - first > 48 ? 7 : 1
  const count = Math.min(52, Math.floor((last - first) / size) + 1)
  if (count < 3) return { pulse: [], peak: 0 }
  const pulse = Array.from({ length: count }, (_, i) => {
    const day = last - (count - 1 - i) * size
    return { key: String(day), day, counts: labels.map(() => 0), total: 0 }
  })
  for (const h of all) {
    const bar = pulse[count - 1 - Math.floor((last - h.day) / size)]
    if (!bar) continue
    bar.counts[labels.indexOf(h.label)]!++
    bar.total++
  }
  return { pulse, peak: Math.max(...pulse.map((b) => b.total)) }
}

/* Compare: what differs first; what is the same after it, quieter. */

export interface ComparedValue extends Reading {
  value: unknown
  digits?: number
  /** A number's share of the largest in its row. */
  share: number | null
  best: boolean
  /** A date's distance from today. */
  day?: number
}
export interface ComparedRow {
  field: Field
  same: boolean
  values: ComparedValue[]
}
export function compareRows(items: Item[], fields: Field[]): ComparedRow[] {
  const rows = fields.map((field): ComparedRow => {
    const raw = items.map((item) => item[field.field])
    const numbers = raw.filter((v): v is number => typeof v === 'number')
    const top = Math.max(...numbers.map(Math.abs))
    const best =
      field.better === 'higher'
        ? Math.max(...numbers)
        : field.better === 'lower'
          ? Math.min(...numbers)
          : null
    // One count of decimals along the row; an average's second one is noise on a larger number.
    const digits =
      field.format || !numbers.length
        ? undefined
        : Math.min(columnDigits(items, field.field) ?? 0, top >= 10 ? 1 : 2)
    const values = raw.map((value): ComparedValue => ({
      ...read(value, { ...field, digits }),
      digits,
      value,
      share:
        typeof value === 'number' && top > 0 && numbers.length > 1 ? Math.abs(value) / top : null,
      best: best != null && value === best,
      ...(isDate(value) && { day: dayOf(value) - today() }),
    }))
    return {
      field,
      same: items.length > 1 && values.every((v) => v.text === values[0]!.text),
      values,
    }
  })
  // Empty in every column says nothing.
  const told = rows.filter((r) => r.values.some((v) => v.value != null && v.value !== ''))
  return [...told.filter((r) => !r.same), ...told.filter((r) => r.same)]
}

/* Ranking: the most first, each bar divided by what it is made of. */

export interface RankPart {
  key: string
  label: string
  tone: Tone
  value: number
}
export interface Ranked {
  key: string
  item: Item
  /** Empty for rows that have no title. */
  title: string
  value: number
  parts: RankPart[]
}
const URGENCY: Tone[] = ['danger', 'warning', 'info', 'success', 'muted']
export function rankingOf(
  items: Item[],
  f: { title?: string; value?: string; split?: string },
): { rows: Ranked[]; parts: RankPart[]; peak: number } {
  const rows = new Map<string, Ranked>()
  const totals = new Map<string, RankPart>()
  const add = (to: RankPart[], part: RankPart) => {
    const had = to.find((p) => p.key === part.key)
    if (had) had.value += part.value
    else to.push({ ...part })
  }
  for (const item of items) {
    const value = Number(f.value ? item[f.value] : 0)
    if (!Number.isFinite(value) || !value) continue
    const title = textOf(item, f.title)
    const row = rows.get(title) ?? { key: title, item, title, value: 0, parts: [] }
    rows.set(title, row)
    row.value += value
    if (!f.split) continue
    const code = pick(item, f.split)
    const key = String(code ?? '')
    const part = { key, label: read(code).text, tone: toneOf(key), value }
    add(row.parts, part)
    if (!totals.has(key)) totals.set(key, { ...part, value: 0 })
    totals.get(key)!.value += value
  }
  // What needs a hand sits at the start of every bar, where lengths compare.
  const parts = [...totals.values()].sort(
    (a, b) => URGENCY.indexOf(a.tone) - URGENCY.indexOf(b.tone) || b.value - a.value,
  )
  const place = new Map(parts.map((p, i) => [p.key, i]))
  const list = [...rows.values()]
  for (const r of list) r.parts.sort((a, b) => place.get(a.key)! - place.get(b.key)!)
  // Rows that belong to nobody aren't in the race: last, whatever they add up to.
  list.sort((a, b) => Number(!a.title) - Number(!b.title) || b.value - a.value)
  return { rows: list, parts, peak: Math.max(0, ...list.map((r) => Math.abs(r.value))) }
}

/** A small line through a list's values: "x,y" points in a 100 × 100 box, or none for under three. */
export function sparkline(data: unknown, y: string | undefined): string[] {
  const values = (Array.isArray(data) ? data : [])
    .map((r) => (typeof r === 'number' ? r : isItem(r) && y ? r[y] : null))
    .filter((v) => typeof v === 'number')
  if (values.length < 3) return []
  const low = Math.min(...values)
  const range = Math.max(...values) - low
  return values.map(
    (v, i) =>
      `${((i / (values.length - 1)) * 100).toFixed(2)},${(range ? 100 - ((v - low) / range) * 100 : 50).toFixed(2)}`,
  )
}
