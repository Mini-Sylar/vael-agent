// Every name a screen uses must exist: fields, filter values, actions and data paths. A wrong one
// draws an empty table or a dead button and says nothing, so the model hears it here, with the right names.
import { fullCatalog } from './catalog'
import { NONE, type OwnEntries } from './app'
import { parseTemplate } from './render/functions'
import type { Query } from './ids'

type C = Record<string, any> & { id: string; component: string }
type Obj = Record<string, any>
export interface KnownSource {
  fields: Record<string, string | readonly string[]>
}
export type KnownSources = Record<string, KnownSource>

const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)
const bound = (v: unknown) => isObj(v) && ('@path' in v || '@call' in v)
const UNITS = ['day', 'week', 'month', 'year']
const NUMBERS = ['number', 'money', 'percent']
const OPS = ['gte', 'lte', 'gt', 'lt', 'contains']
/** Words for the person asking, which no row holds. */
const ME = /^[@$]?(me|my|mine|myself|self|current[ _-]?user)$/i
const quoted = (list: readonly unknown[]) => list.map((v) => JSON.stringify(v)).join(', ')

/** Letters to change to get from a to b. */
function distance(a: string, b: string) {
  let row = [...Array(b.length + 1).keys()]
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(
        row[j]! + 1,
        next[j - 1]! + 1,
        row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      )
    row = next
  }
  return row[b.length]!
}
/** `Did you mean "guest"? ` when one name is close, then every name there is. */
function names(wrong: string, all: Iterable<string>, what: string) {
  const list = [...all]
  const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
  const near = list
    .map((n) => [n, distance(plain(wrong).slice(0, 60), plain(n))] as const)
    .sort((a, b) => a[1] - b[1])[0]
  const close = near && near[1] <= Math.max(1, Math.floor(wrong.length / 4))
  return `${close ? ` Did you mean "${near[0]}"?` : ''} ${what}: ${list.join(', ') || 'none'}.`
}

const groupsOf = (q: Query) =>
  q.measures?.length && q.groupBy ? [q.groupBy].flat().map((g) => String(g).split(':')[0]!) : []
/** The fields of what a query gives; null when its source isn't known. */
function fieldsOf(q: Query, sources: KnownSources) {
  if (q.measures?.length) return new Set([...groupsOf(q), ...q.measures.map((m) => m?.as)])
  const source = sources[q.source]
  // Rows carry an id whether or not the app lists it.
  return source ? new Set([...Object.keys(source.fields), 'id']) : null
}
const isList = (q: Query) => !!q.groupBy || !q.measures?.length

/** Queries: sources, fields, filter values, units and sums that can't work. */
export function queryErrors(queries: Query[], sources: KnownSources): string[] {
  const errors: string[] = []
  const at = new Map<string, string>()
  for (const q of queries) {
    if (typeof q?.path !== 'string' || !q.path.startsWith('/')) {
      errors.push(
        `A query on "${q?.source}" needs a path that starts with "/", e.g. "/${q?.source}".`,
      )
      continue
    }
    const same = JSON.stringify(q)
    if ((at.get(q.path) ?? same) !== same)
      errors.push(
        `Two queries write to "${q.path}", so one hides the other. Give each its own path.`,
      )
    at.set(q.path, same)
    const source = Object.hasOwn(sources, q.source) ? sources[q.source] : undefined
    if (!source) {
      errors.push(
        `Unknown source "${q.source}".${names(String(q.source), Object.keys(sources), 'Sources')}`,
      )
      continue
    }
    const has = (field: unknown) =>
      field === 'id' || (typeof field === 'string' && Object.hasOwn(source.fields, field))
    const lost = (use: string, field: unknown) =>
      errors.push(
        `Query "${q.path}" ${use} "${field}", which ${q.source} doesn't have.${names(String(field), Object.keys(source.fields), 'Its fields')}`,
      )
    for (const [field, want] of Object.entries(isObj(q.where) ? q.where : {})) {
      if (!has(field)) {
        lost('filters on', field)
        continue
      }
      if (isObj(want) && !bound(want)) {
        const op = Object.keys(want).find((k) => !OPS.includes(k))
        if (op)
          errors.push(
            `Query "${q.path}" filters ${field} with "${op}", which doesn't exist. Use ${OPS.join(', ')}, a value or a list of values.`,
          )
        continue
      }
      const kind = source.fields[field]
      for (const v of [want].flat()) {
        if (v == null || v === '' || typeof v === 'object') continue
        if (Array.isArray(kind) && !kind.includes(String(v)))
          errors.push(
            `Query "${q.path}" filters ${field} by ${JSON.stringify(v)}, which is never its value. Its values: ${quoted(kind)}.`,
          )
        if (kind === 'text' && ME.test(String(v))) {
          const mine = Object.keys(source.fields).find(
            (f) => source.fields[f] === 'boolean' && /^(is_?)?(mine|my|me)/i.test(f),
          )
          errors.push(
            `Query "${q.path}" filters ${field} by ${JSON.stringify(v)}, which no row holds, so nothing shows. ${mine ? `Filter by "${mine}": true instead.` : `Use the person's own name or id as the rows write it. If you don't know it, leave the filter out and say so.`}`,
          )
        }
        const type =
          kind === 'boolean' ? 'boolean' : NUMBERS.includes(kind as string) ? 'number' : null
        if (type && typeof v !== type)
          errors.push(
            `Query "${q.path}" filters ${field} by ${JSON.stringify(v)}, but it is a ${type}: write it without quotes.`,
          )
      }
    }
    for (const g of q.groupBy ? [q.groupBy].flat() : []) {
      const [field, unit] = String(g).split(':')
      if (!has(field)) lost('groups by', field)
      else if (unit && !UNITS.includes(unit))
        errors.push(
          `Query "${q.path}" groups ${field} by "${unit}". The units are ${UNITS.join(', ')}.`,
        )
      else if (unit && source.fields[field!] !== 'date')
        errors.push(
          `Query "${q.path}" groups ${field} by ${unit}, but ${field} isn't a date. Write "${field}" on its own.`,
        )
    }
    for (const m of q.measures ?? []) {
      if (!m || m.op === 'count') continue
      const kind = source.fields[m.field!]
      if (!has(m.field)) lost(`takes the ${m.op} of`, m.field)
      else if (!NUMBERS.includes(kind as string) && !(kind === 'date' && /^(min|max)$/.test(m.op)))
        errors.push(
          `Query "${q.path}" takes the ${m.op} of ${m.field}, which isn't a number. Count rows instead, or pick a number field.`,
        )
    }
    const out = fieldsOf(q, sources)!
    for (const s of q.sort ?? [])
      if (!out.has(s?.field) && isList(q))
        errors.push(
          `Query "${q.path}" sorts by "${s?.field}", which its rows don't have.${names(String(s?.field), out, 'They have')}`,
        )
  }
  return errors
}

/** Every event an action sends to the app, at any depth. */
export function actionErrors(list: C[], actions: string[]): string[] {
  const errors = new Set<string>()
  const walk = (v: unknown, id: string) => {
    if (Array.isArray(v)) return v.forEach((x) => walk(x, id))
    if (!isObj(v)) return
    const name = isObj(v.event) ? v.event.name : undefined
    if (typeof name === 'string' && !actions.includes(name))
      errors.add(
        `"${id}" runs "${name}", which this app doesn't have, so nothing would happen.${names(name, actions, 'Its actions')} If none fits, leave the control out and say what can't be done.`,
      )
    Object.values(v).forEach((x) => walk(x, id))
  }
  for (const c of list) walk(c, String(c?.id))
  return [...errors]
}

/** Props that name fields of the list in another prop: the list's prop, then the props that name. */
const NAMING: Record<string, [list: string, ...props: string[]]> = {
  Record: ['item', 'title', 'description', 'status', 'start', 'end'],
  Agenda: ['items', 'date', 'end', 'title', 'description', 'status', 'person'],
  Activity: ['items', 'date', 'kind', 'title', 'person', 'before', 'after'],
  Compare: ['items', 'title', 'description'],
  Ranking: ['items', 'title', 'value', 'split'],
  Chart: ['data', 'x', 'y'],
  Series: ['data', 'x', 'y'],
  Stat: ['trend', 'y'],
  DataTable: ['data', 'rowKey'],
  Sortable: ['items', 'itemKey', 'labelKey'],
}

/**
 * Data paths: each one read must be written by something, and each field read must be in its rows.
 * Only says so when it is sure: a value it can't follow is left alone.
 */
export function pathErrors(
  list: C[],
  childrenOf: (id: string) => string[],
  queries: Query[],
  data: Obj,
  sources: KnownSources,
  own: OwnEntries = NONE,
): string[] {
  const errors = new Set<string>()
  const byId = new Map(list.map((c) => [c.id, c]))
  const { components } = fullCatalog(own).document
  const twoWay = (c: C, prop: string) =>
    // An app's component may write any prop bound to it.
    c.component in own ||
    !!components[c.component]?.properties[prop]?.description?.includes('Two-way')

  // What writes: queries, the call's own data, setValue and two-way props.
  const written = new Set(queries.map((q) => q.path))
  const leaves = (v: unknown, path: string) => {
    if (isObj(v) && Object.keys(v).length)
      Object.entries(v).forEach(([k, x]) => leaves(x, `${path}/${k}`))
    else if (path) written.add(path)
  }
  leaves(data, '')
  const reads: { id: string; path: string }[] = []
  const collect = (v: unknown, id: string, read: (path: string) => void) => {
    if (Array.isArray(v)) return v.forEach((x) => collect(x, id, read))
    if (!isObj(v)) return
    if (typeof v['@path'] === 'string') return read(v['@path'])
    if (typeof v.componentId === 'string' && typeof v.path === 'string') return read(v.path)
    const args = v.args as Obj | undefined
    if (v['@call'] === 'setValue' && typeof args?.to === 'string' && args.to.startsWith('/'))
      written.add(args.to)
    if (v['@call'] === 'formatString' && typeof args?.value === 'string')
      return parseTemplate(args.value).forEach((p) => collect(p, id, read))
    Object.values(v).forEach((x) => collect(x, id, read))
  }
  const relative = new Map<string, string[]>()
  for (const c of list)
    for (const [k, v] of Object.entries(c)) {
      if (isObj(v) && typeof v['@path'] === 'string' && twoWay(c, k)) {
        if (v['@path'].startsWith('/')) written.add(v['@path'])
        else relative.set(c.id, [...(relative.get(c.id) ?? []), v['@path']])
        continue
      }
      // Empty until the app has something to say, which is how a form starts.
      if (k === 'error' || k === 'invalid') continue
      collect(v, c.id, (path) => {
        if (path.startsWith('/')) reads.push({ id: `"${c.id}"`, path })
        else relative.set(c.id, [...(relative.get(c.id) ?? []), path])
      })
    }
  for (const q of queries)
    collect(q.where, '', (path) => reads.push({ id: `Query "${q.path}"`, path }))

  const covers = (a: string, b: string) => a === b || b.startsWith(`${a}/`)
  /** The query a path reads from, and the rest of the path after it. */
  const from = (path: string) => {
    const q = queries
      .filter((x) => covers(x.path, path))
      .sort((a, b) => b.path.length - a.path.length)[0]
    return q && { q, rest: path.slice(q.path.length).split('/').filter(Boolean) }
  }
  const missing = (id: string, field: string, fields: Iterable<string>, of: string) =>
    errors.add(`${id} reads "${field}", which ${of} doesn't have.${names(field, fields, 'It has')}`)

  for (const { id, path } of reads) {
    if (/^\/(event|\$slots)?(\/|$)/.test(path)) continue
    if (![...written].some((w) => covers(w, path) || covers(path, w))) {
      errors.add(
        `${id} reads ${path}, but nothing writes it, so it stays empty.${names(path, written, 'Paths with data')}`,
      )
      continue
    }
    const hit = from(path)
    const fields = hit && fieldsOf(hit.q, sources)
    if (!fields) continue
    const field = isList(hit.q)
      ? /^\d+$/.test(hit.rest[0] ?? '')
        ? hit.rest[1]
        : undefined
      : hit.rest[0]
    if (field && !fields.has(field)) missing(id, field, fields, hit.q.path)
  }

  /** The fields of the rows a value holds, when it is a query's result (or one row of it). */
  const rowsOf = (v: unknown): { fields: Set<string>; path: string } | null => {
    if (!isObj(v)) return null
    if (v['@call'] === 'filter') return rowsOf(v.args?.of)
    if (typeof v['@path'] !== 'string') return null
    const hit = from(v['@path'])
    if (!hit || hit.rest.length > (isList(hit.q) && /^\d+$/.test(hit.rest[0] ?? '') ? 1 : 0))
      return null
    const fields = fieldsOf(hit.q, sources)
    return fields && { fields, path: hit.q.path }
  }
  type Rows = ReturnType<typeof rowsOf>
  // A ready-made view shows text with a space as it is; anything else is a field.
  const check = (id: string, name: unknown, rows: Rows) => {
    if (rows && typeof name === 'string' && name && !/\s/.test(name) && !rows.fields.has(name))
      missing(`"${id}"`, name, rows.fields, rows.path)
  }
  const inFunctions = (v: unknown, id: string) => {
    if (Array.isArray(v)) return v.forEach((x) => inFunctions(x, id))
    if (!isObj(v)) return
    const rows = '@call' in v ? rowsOf(v.args?.of) : null
    if (rows)
      for (const name of [v.args.field, v.args.fields, Object.keys(v.args.where ?? {})].flat())
        check(id, name, rows)
    Object.values(v).forEach((x) => inFunctions(x, id))
  }
  for (const c of list) {
    inFunctions(c, c.id)
    const [at, ...props] = NAMING[c.component] ?? []
    const rows = at ? rowsOf(c[at]) : null
    if (!rows) continue
    for (const k of props) for (const name of [c[k]].flat()) check(c.id, name, rows)
    // Compare and Record take a list of fields, Activity a list of dates.
    for (const f of [c.fields, c.events].flat())
      for (const name of isObj(f) ? [f.field, f.date, f.person] : [f]) check(c.id, name, rows)
    if (/^(DataTable|Agenda|Activity)$/.test(c.component))
      collect(c.onRowClick ?? c.onSelect, c.id, (path) => {
        const [first, field] = path.split('/').filter(Boolean)
        if (path.startsWith('/event/') && first === 'event') check(c.id, field, rows)
      })
  }

  // Templates: which rows each repeated component draws, so its own paths can be checked.
  const seen = new Set<string>()
  const visit = (id: string, item: Rows, table: Rows) => {
    const c = byId.get(id)
    if (!c || seen.has(id)) return
    seen.add(id)
    for (const path of relative.get(id) ?? [])
      check(id, path.split('/')[0]!.replace(/^\.$/, ''), item)
    // A column with its own cell may be named anything.
    if (c.component === 'TableColumn' && !(c.cellTemplate && !c.sortable)) check(id, c.field, table)
    const rows =
      c.component === 'DataTable'
        ? rowsOf(c.data)
        : c.component === 'Sortable'
          ? rowsOf(c.items)
          : null
    const templates = new Map<string, Rows>()
    for (const [k, v] of Object.entries(c)) {
      if (isObj(v) && typeof v.componentId === 'string')
        templates.set(v.componentId, rowsOf({ '@path': v.path }))
      else if (k.endsWith('Template') && typeof v === 'string')
        templates.set(v, c.component === 'TableColumn' ? table : rows)
    }
    for (const child of childrenOf(id))
      visit(
        child,
        templates.has(child) ? templates.get(child)! : item,
        c.component === 'DataTable' ? rows : null,
      )
    for (const [child, r] of templates) visit(child, r, null)
  }
  visit('root', null, null)
  return [...errors]
}
