// A follow-up call may send only what changes on a screen ("update": true). This puts the calls so far
// together into the screen they make, the same way on the server (to check it) and the page (to draw it).
import { tidyComponent, type RenderInput } from './ids'

type Call = Partial<RenderInput> | null | undefined
type Component = Record<string, unknown>
const isObject = (v: unknown): v is Component => !!v && typeof v === 'object' && !Array.isArray(v)
const listOf = <T>(v: T[] | undefined): T[] =>
  Array.isArray(v) ? v.filter((x) => isObject(x)) : []

/** What a change leaves of a component: its new props over the old ones; null takes one away. */
function changed(old: Component | undefined, now: Component) {
  // Another kind of component starts over: its old props mean nothing to it.
  const same = old && (now.component === undefined || now.component === old.component)
  return Object.fromEntries(
    Object.entries({ ...(same ? old : {}), ...now }).filter(([, v]) => v !== null),
  )
}
const merge = (a: unknown, b: unknown): unknown =>
  isObject(a) && isObject(b)
    ? Object.fromEntries(
        [...new Set([...Object.keys(a), ...Object.keys(b)])].map((k) => [
          k,
          k in b ? merge(a[k], b[k]) : a[k],
        ]),
      )
    : b

/** The ids the root leads to. Any text that is an id counts, so a component is never dropped by mistake. */
function placed(byId: Map<unknown, Component>) {
  const seen = new Set<unknown>()
  const next: unknown[] = ['root']
  while (next.length) {
    const id = next.pop()
    const c = byId.get(id)
    if (!c || seen.has(id)) continue
    seen.add(id)
    for (const v of Object.values(c))
      for (const x of Array.isArray(v) ? v : [v]) next.push(isObject(x) ? x.componentId : x)
  }
  return seen
}

/** A call as the app holds it: its arguments as text, or already parsed. Null when they don't parse. */
export function readCall(call: unknown): Partial<RenderInput> | null {
  try {
    const v = typeof call === 'string' ? JSON.parse(call) : call
    return isObject(v) ? (v as Partial<RenderInput>) : null
  } catch {
    return null
  }
}

/** One change on top of a screen. */
function changeScreen(screen: Partial<RenderInput>, call: Partial<RenderInput>): RenderInput {
  const byId = new Map<unknown, Component>(
    listOf(screen.components).map((c) => [c.id, tidyComponent(c)]),
  )
  const sent = listOf(call.components).map(tidyComponent)
  for (const c of sent) byId.set(c.id, changed(byId.get(c.id), c))
  // What the change took off the screen goes; what it adds but never places is the model's to fix.
  const keep = placed(byId)
  for (const c of sent) keep.add(c.id)
  const components = [...byId.values()].filter((c) => !byId.has('root') || keep.has(c.id))
  const queries = new Map(listOf(screen.queries).map((q) => [q.path, q]))
  const asked = new Set(listOf(call.queries).map((q) => q.path))
  for (const q of listOf(call.queries)) queries.set(q.path, q)
  // A query nothing reads any more isn't loaded.
  const text = JSON.stringify([components, [...queries.values()].map((q) => q.where)])
  return {
    surfaceId: call.surfaceId!,
    data: merge(screen.data ?? {}, call.data ?? {}) as Record<string, unknown>,
    queries: [...queries.values()].filter((q) => asked.has(q.path) || text.includes(q.path)),
    components,
  }
}

/**
 * The screen the last call makes, with the calls before it: that call itself, or, for a change, the
 * screen it changes with the change on top. Null when that screen isn't among them.
 */
export function screenOf(calls: readonly Call[]): Partial<RenderInput> | null {
  const last = calls.at(-1)
  if (!last?.update) return last ?? null
  let screen: Partial<RenderInput> | null = null
  for (const call of calls) {
    if (call?.surfaceId !== last.surfaceId) continue
    if (!call!.update) screen = call!
    else if (screen) screen = changeScreen(screen, call!)
  }
  return screen
}
