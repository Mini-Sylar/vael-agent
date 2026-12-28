// Checks a render_a2ui call with web_core's own processor: catalog schemas, child references and the root.
import { MessageProcessor } from '@a2ui/web_core/v1_0'
import { fullCatalog } from './catalog'
import { tasteErrors } from './taste'
import { parseTemplate } from './render/functions'
import { CATALOG_ID, VERSION, tidyComponent, type RenderInput } from './ids'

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

export type RenderResult = { ok: true; components: number } | { ok: false; errors: string[] }

/** What the model should hear back: ok, or every error so it can fix them in one retry. */
export function validateRender(
  input: Partial<RenderInput>,
  options: { sources?: string[]; actions?: string[] } = {},
): RenderResult {
  const errors: string[] = []
  const list = (Array.isArray(input?.components) ? input.components : []).map((c) =>
    c && typeof c === 'object' ? tidyComponent(c) : c,
  )
  if (!input?.surfaceId) errors.push('surfaceId is missing.')
  if (!list.length) errors.push('components is empty.')
  const { catalog, document } = fullCatalog()
  const processor = new MessageProcessor([catalog as never], () => {})
  processor.processMessages([
    { version: VERSION, createSurface: { surfaceId: 'check', catalogId: CATALOG_ID } } as never,
  ])
  const refused = new Set<string>()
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
  for (const q of Array.isArray(input?.queries) ? input.queries : [])
    errors.push(...oldSyntax(q?.where, `query "${q?.path}" where`))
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
  for (const q of Array.isArray(input?.queries) ? input.queries : []) {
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
      if (typeof c?.id === 'string' && !refused.has(c.id) && !seen.has(c.id))
        errors.push(
          `"${c.id}" is not inside root or any of its children, so it is never shown. Place it, or drop it and say what can't be done.`,
        )
  }
  // Design checks, once the structure is sound (they read the tree).
  if (!errors.length && surface)
    errors.push(
      ...tasteErrors(
        list as never,
        (id) => (surface.componentsModel.has(id) ? surface.componentsModel.getChildIds(id) : []),
        input.queries ?? [],
      ),
    )
  if (options.sources)
    for (const q of input.queries ?? [])
      if (!options.sources.includes(q.source))
        errors.push(`Unknown source "${q.source}"; use one of ${options.sources.join(', ')}.`)
  return errors.length
    ? { ok: false, errors: errors.slice(0, 15) }
    : { ok: true, components: list.length }
}
