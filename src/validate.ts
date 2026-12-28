// Checks a render_a2ui call with web_core's own processor: catalog schemas, child references and the root.
import { MessageProcessor } from '@a2ui/web_core/v1_0'
import type { OwnEntries } from './app'
import { fullCatalog, type CatalogDocument } from './catalog'
import { tasteErrors } from './taste'
import { actionErrors, pathErrors, queryErrors, type KnownSources } from './names'
import { parseTemplate } from './render/functions'
import { BY_ITSELF, PICTURES, isAway } from './safe'
import { CATALOG_ID, VERSION, tidyComponent, tidyQuery, type RenderInput } from './ids'

type C = Record<string, any>

/** A2UI 0.9 bindings and calls, which 1.0 reads as plain data: the screen would show an object. */
function oldSyntax(v: unknown, at: string): string[] {
  if (Array.isArray(v)) return v.flatMap((x, i) => oldSyntax(x, `${at}[${i}]`))
  if (!v || typeof v !== 'object') return []
  const o = v as Record<string, unknown>
  const out: string[] = []
  if (typeof o.path === 'string' && !('componentId' in o))
    out.push(`${at}: write a binding as {"@path": "${o.path}"}, not {"path": …}.`)
  if (typeof o.call === 'string') out.push(`${at}: write a call as {"@call": "${o.call}", …}.`)
  if ('returnType' in o && ('@call' in o || 'call' in o))
    out.push(`${at}: drop "returnType"; a call doesn't carry it.`)
  for (const [k, x] of Object.entries(o)) out.push(...oldSyntax(x, `${at}.${k}`))
  return out
}

/** Calls to functions the page doesn't have, and text templates it can't read: both would draw nothing. */
function badCalls(v: unknown, at: string, known: (name: string) => boolean): string[] {
  if (Array.isArray(v)) return v.flatMap((x, i) => badCalls(x, `${at}[${i}]`, known))
  if (!v || typeof v !== 'object') return []
  const o = v as Record<string, unknown>
  const out: string[] = []
  const name = o['@call']
  if (typeof name === 'string' && !known(name)) out.push(`${at}: there is no function "${name}".`)
  const text = (o.args as { value?: unknown } | undefined)?.value
  if (name === 'formatString' && typeof text === 'string')
    try {
      out.push(...badCalls(parseTemplate(text), at, known))
    } catch (e) {
      out.push(`${at}: ${(e as Error).message}.`)
    }
  for (const [k, x] of Object.entries(o)) out.push(...badCalls(x, `${at}.${k}`, known))
  return out
}

/**
 * Ids written with a dash ("login-card"), which A2UI refuses and the page draws all the same:
 * renamed here, wherever one is used, so the rest of the screen is checked.
 */
function plainIds(
  list: C[],
  document: CatalogDocument,
): { list: C[]; asWritten(text: string): string } {
  const taken = new Set(list.map((c) => c?.id))
  const renamed = new Map<string, string>()
  for (const id of taken) {
    const plain = typeof id === 'string' ? id.replace(/-/g, '_') : id
    if (typeof id === 'string' && plain !== id && !taken.has(plain)) renamed.set(id, plain)
  }
  if (!renamed.size) return { list, asWritten: (text) => text }
  const name = (v: unknown): unknown => {
    if (typeof v === 'string') return renamed.get(v) ?? v
    if (Array.isArray(v)) return v.map(name)
    const t = v as { componentId?: string } | null
    return t?.componentId ? { ...t, componentId: name(t.componentId) } : v
  }
  const plain = list.map((c) => {
    if (!c || typeof c !== 'object') return c
    const props = document.components[c.component]?.properties ?? {}
    return Object.fromEntries(
      Object.entries(c).map(([k, v]) => [
        k,
        k === 'id' || k === 'children' || /Child(List)?$/.test(props[k]?.$ref ?? '') ? name(v) : v,
      ]),
    ) as C
  })
  // Errors name a part the way the model wrote it, so its fix finds that part.
  const written = new Map([...renamed].map(([id, to]) => [to, id]))
  return { list: plain, asWritten: (text) => text.replace(/\w+/g, (w) => written.get(w) ?? w) }
}

/** An address on another site: written out, or the start of one put together from data. */
const goesAway = (v: any): boolean =>
  typeof v === 'string'
    ? isAway(v)
    : v?.['@call'] === 'formatString' && typeof v.args?.value === 'string' && isAway(v.args.value)
/** What the page won't do: load another site's picture, send data in a link, act by itself. */
function unsafe(c: C): string[] {
  const out: string[] = []
  const picture = Object.hasOwn(PICTURES, c.component) ? PICTURES[c.component]! : ''
  if (picture && goesAway(c[picture]))
    out.push(
      `"${c.id}".${picture}: a picture from another site must be an address the rows hold. Bind that field, or leave it out.`,
    )
  for (const [k, v] of Object.entries(c))
    if (BY_ITSELF.test(k) && v?.event)
      out.push(
        `"${c.id}".${k}: an action only runs when the person does something. Put the event on onClick, onChange or onSelect.`,
      )
  const links = (v: any): void => {
    if (!v || typeof v !== 'object') return
    if (v['@call'] === 'openUrl' && typeof v.args?.url !== 'string' && goesAway(v.args?.url))
      out.push(
        `"${c.id}": a link to another site can't be made from data. Write the whole address, or bind a field that holds it.`,
      )
    Object.values(v).forEach(links)
  }
  links(c)
  return out
}

/** Literals outside what an app's component takes: a number past its min or max, a date in words. */
function rangeErrors(c: C, props: Record<string, any>): string[] {
  return Object.entries(c).flatMap(([k, v]) => {
    const s = props[k]
    if (!s || (typeof v !== 'number' && typeof v !== 'string')) return []
    if (s['x-date'] && !/^\d{4}-\d{2}-\d{2}/.test(String(v)))
      return [`"${c.id}".${k}: "${v}" is not a date. Write it as YYYY-MM-DD.`]
    const min = s['x-min']
    const max = s['x-max']
    if ((min == null || v >= min) && (max == null || v <= max)) return []
    const range =
      min == null ? `${max} or less` : max == null ? `${min} or more` : `from ${min} to ${max}`
    return [`"${c.id}".${k}: ${v} is out of range. It takes ${range}.`]
  })
}

export type RenderResult = { ok: true; components: number } | { ok: false; errors: string[] }

/** What the model should hear back: ok, or every error so it can fix them in one retry. */
export function validateRender(
  input: Partial<RenderInput>,
  options: {
    sources?: KnownSources
    actions?: string[]
    /** The ids a change sent: a part left over from before is dropped, not an error. */
    sent?: ReadonlySet<unknown>
    /** The app's own components. */
    own?: OwnEntries
  } = {},
): RenderResult {
  const errors: string[] = []
  const { catalog, document } = fullCatalog(options.own)
  const { list, asWritten } = plainIds(
    (Array.isArray(input?.components) ? input.components : []).map((c) =>
      c && typeof c === 'object' ? tidyComponent(c) : c,
    ),
    document,
  )
  const queries = (Array.isArray(input?.queries) ? input.queries : [])
    .filter((q) => q && typeof q === 'object')
    .map(tidyQuery)
  if (!input?.surfaceId) errors.push('surfaceId is missing.')
  if (!list.length) errors.push('components is empty.')
  const processor = new MessageProcessor([catalog as never], () => {})
  processor.processMessages([
    { version: VERSION, createSurface: { surfaceId: 'check', catalogId: CATALOG_ID } } as never,
  ])
  const refused = new Set<string>()
  const taken = new Set([...(options.sent ?? [])].map((id) => String(id).replace(/-/g, '_')))
  // One component per message, so one bad component doesn't hide the others' errors.
  for (const c of list) {
    if (!c || typeof c.id !== 'string' || typeof c.component !== 'string') {
      errors.push(`A component has no id or component: ${JSON.stringify(c).slice(0, 80)}`)
      continue
    }
    if (!catalog.components.has(c.component)) {
      refused.add(c.id)
      errors.push(
        `"${c.component}" (${c.id}) is not in the catalog. Use a component the catalog has (the app's own come first); a custom view is a Canvas with Bar, Label and Line marks.`,
      )
      continue
    }
    const res = processor.processMessagesWithErrors([
      { version: VERSION, updateComponents: { surfaceId: 'check', components: [c] } } as never,
    ]) as { error?: { message?: string } }[]
    if (res.length) refused.add(c.id)
    errors.push(...res.map((e) => e.error?.message ?? JSON.stringify(e)))
    errors.push(...unsafe(c))
    errors.push(...rangeErrors(c, document.components[c.component]?.properties ?? {}))
    // The most common slip: a template written as a list. Say the right form.
    for (const [k, v] of Object.entries(c))
      if (Array.isArray(v) && v.some((x) => x && typeof x === 'object' && 'componentId' in x))
        errors.push(
          `"${c.id}".${k}: a template is one object, {"componentId": "row", "path": "/items"}, not a list.`,
        )
    for (const [k, v] of Object.entries(c))
      if (k !== 'id' && k !== 'component')
        errors.push(
          ...oldSyntax(v, `"${c.id}".${k}`),
          ...badCalls(v, `"${c.id}".${k}`, (n) => n === '@index' || catalog.functions.has(n)),
        )
  }
  for (const q of queries) errors.push(...oldSyntax(q?.where, `query "${q?.path}" where`))
  // Lists linked into a group move items between them; without onTransfer the move is never saved.
  const entries = document.components as Record<string, { properties: Record<string, object> }>
  for (const c of list) {
    const props = entries[c?.component as string]?.properties ?? {}
    const group = Object.keys(props).find((k) => 'x-group' in props[k]!)
    if (group && c[group] && !c.onTransfer)
      errors.push(
        `"${c.id}" is in group "${c[group]}" but has no onTransfer, so a move is never saved. Add an onTransfer action.`,
      )
  }
  // Rows of a record the app can open (openBooking for bookings) open it on click.
  const bound = (v: unknown, path: string) =>
    JSON.stringify(v ?? null).includes(`"@path":"${path}"`)
  const byId = new Map(list.map((c) => [c?.id, c]))
  const clicks = (id: unknown, depth = 0): boolean => {
    const c = byId.get(id as string)
    if (!c || depth > 6) return false
    if (c.onClick || c.onRowClick) return true
    const kids = Array.isArray(c.children) ? c.children : []
    return kids.some((k) => clicks(k, depth + 1))
  }
  for (const q of queries) {
    const singular = String(q?.source ?? '').replace(/s$/, '')
    const opener = options.actions?.find((a) => a.toLowerCase() === `open${singular}`.toLowerCase())
    if (!opener || q.groupBy || q.measures?.length) continue
    for (const c of list) {
      if (!c) continue
      const table = Object.values(c).some((v) => bound(v, q.path)) && 'columns' in c
      const tpl = c.children as { componentId?: string; path?: string } | undefined
      const repeats = !Array.isArray(tpl) && tpl?.path === q.path ? tpl.componentId : null
      if (table && !c.onRowClick)
        errors.push(
          `"${c.id}" lists ${q.source} that can't be opened. Add onRowClick: {"event": {"name": "${opener}", "context": {"id": {"@path": "/event/id"}}}}.`,
        )
      else if (repeats && !clicks(repeats))
        errors.push(
          `"${repeats}" shows one of ${q.source} but can't be opened. Add onClick: {"event": {"name": "${opener}", "context": {"id": {"@path": "id"}}}}.`,
        )
    }
  }
  if (list.length && !list.some((c) => c?.id === 'root')) errors.push('No component has id "root".')
  const surface = processor.getSurface('check')
  // Every child id must exist in the call; one refused above already has its own error.
  const ids = new Set(list.map((c) => c?.id))
  // A template over the item's own data (a thread of replies) may repeat itself: the data ends it.
  const always = (id: string) => {
    const nested = new Set(
      Object.values(byId.get(id) ?? {}).map((v) => {
        const t = v as { componentId?: string; path?: string } | null
        return t?.componentId && !String(t.path).startsWith('/') ? t.componentId : null
      }),
    )
    return surface!.componentsModel.has(id)
      ? surface!.componentsModel.getChildIds(id).filter((k) => !nested.has(k))
      : []
  }
  const insideItself = (id: string) => {
    const seen = new Set<string>()
    const next = [...always(id)]
    for (let at; (at = next.pop()) !== undefined;) {
      if (at === id) return true
      if (seen.has(at)) continue
      seen.add(at)
      next.push(...always(at))
    }
    return false
  }
  for (const c of list) {
    const id = typeof c?.id === 'string' ? c.id : null
    if (!id || refused.has(id) || !surface?.componentsModel.has(id)) continue
    for (const child of surface.componentsModel.getChildIds(id))
      if (!ids.has(child))
        errors.push(`"${id}" lists child "${child}", which no component has as its id.`)
    if (insideItself(id)) errors.push(`"${id}" contains itself, so it is never shown.`)
  }
  // Everything must hang from root; a component nothing lists is never drawn.
  // Only once nothing is refused: a refused parent's children would all look orphaned.
  if (!refused.size && surface?.componentsModel.has('root')) {
    const seen = new Set<string>()
    const walk = (id: string) => {
      if (seen.has(id) || !surface.componentsModel.has(id)) return
      seen.add(id)
      for (const child of surface.componentsModel.getChildIds(id)) walk(child)
    }
    walk('root')
    for (const c of list)
      if (
        typeof c?.id === 'string' &&
        !seen.has(c.id) &&
        (!options.sent || taken.has(c.id.replace(/-/g, '_')))
      )
        errors.push(
          `"${c.id}" is not inside root or any of its children, so it is never shown. Place it, or drop it and say what can't be done.`,
        )
  }
  // Design checks, once the structure is sound (they read the tree).
  const sound = !errors.length && surface
  if (sound)
    errors.push(
      ...tasteErrors(
        list as never,
        (id) => (surface.componentsModel.has(id) ? surface.componentsModel.getChildIds(id) : []),
        queries,
      ),
    )
  if (options.sources && sound)
    errors.push(
      ...pathErrors(
        list as never,
        (id) => (surface.componentsModel.has(id) ? surface.componentsModel.getChildIds(id) : []),
        queries.filter((q) => typeof q.path === 'string'),
        input.data ?? {},
        options.sources,
        options.own,
      ),
    )
  if (options.sources) errors.unshift(...queryErrors(queries, options.sources))
  if (options.actions) errors.push(...actionErrors(list as never, options.actions))
  return errors.length
    ? { ok: false, errors: errors.slice(0, 15).map(asWritten) }
    : { ok: true, components: list.length }
}
