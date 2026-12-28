// What vael-agent/devtools knows about the page's screens. Listens once `listen` runs.
import { shallowReactive, shallowRef } from 'vue'
import { DEVTOOLS, type DevEvent } from '../devtools'
import type { Surface } from './surface'

type Of<T extends DevEvent['type']> = Omit<Extract<DevEvent, { type: T }>, 'type' | 'surface'>
export interface DevScreen {
  key: number
  surface: Surface
  calls: readonly unknown[]
  done: boolean
  check?: Of<'call'>['check']
  /** The last run of each query, by path. */
  queries: Of<'query'>[]
  actions: (Of<'action'> & { key: number })[]
  failures: Of<'failed'>[]
}

/** Newest first. */
export const screens = /* @__PURE__ */ shallowRef<DevScreen[]>([])
let keys = 0

function hear(event: DevEvent) {
  const { surface } = event
  if (event.type === 'close') {
    screens.value = screens.value.filter((s) => s.surface !== surface)
    return
  }
  let screen = screens.value.find((s) => s.surface === surface)
  if (!screen) {
    screen = shallowReactive<DevScreen>({
      key: ++keys,
      surface,
      calls: [],
      done: false,
      queries: [],
      actions: [],
      failures: [],
    })
    screens.value = [screen, ...screens.value]
  }
  if (event.type === 'call')
    Object.assign(screen, { calls: event.calls, done: event.done, check: event.check })
  else if (event.type === 'query')
    screen.queries = [
      ...screen.queries.filter((q) => q.query.path !== event.query.path),
      event,
    ].sort((a, b) => a.query.path.localeCompare(b.query.path))
  else if (event.type === 'action')
    screen.actions = [{ ...event, key: ++keys }, ...screen.actions].slice(0, 50)
  else if (event.type === 'failed')
    screen.failures = [...screen.failures.filter((f) => f.id !== event.id), event]
}
export function listen() {
  if (typeof window !== 'undefined')
    (globalThis as unknown as Record<symbol, typeof hear>)[DEVTOOLS] = hear
}

export interface DevNode {
  value: string
  label: string
  /** What is written after the label. */
  text: string
  id?: string
  children?: DevNode[]
}

/** The components as they nest. A template shows once, not once per item. */
export function componentTree(surface: Surface, id = 'root', above: string[] = []): DevNode[] {
  const c = surface.component(id).value
  const value = [...above, id].join('/')
  if (!c) return [{ value, label: id, text: 'not sent', id }]
  const { child = [], children = [] } = surface.kit.shape(c.type) ?? {}
  const ids = [...child, ...children].flatMap((k) => {
    const v = c.props[k]
    const list = Array.isArray(v) ? v : [v?.componentId ?? v]
    return list.filter((x) => typeof x === 'string' && x !== id && !above.includes(x))
  })
  const inside = ids.flatMap((x) => componentTree(surface, x, [...above, id]))
  return [{ value, label: c.type, text: id, id, ...(inside.length && { children: inside }) }]
}

const SHOWN = 50
/** Data as a tree: the first items of a long list, then how many more there are. */
export function dataTree(v: unknown, path = ''): DevNode[] {
  if (!v || typeof v !== 'object') return []
  const entries = Object.entries(v)
  const nodes = entries.slice(0, SHOWN).map(([k, x]): DevNode => {
    const value = `${path}/${k}`
    const children = dataTree(x, value)
    const text = Array.isArray(x)
      ? `${x.length} ${x.length === 1 ? 'item' : 'items'}`
      : children.length
        ? ''
        : (JSON.stringify(x) ?? String(x))
    return { value, label: k, text, ...(children.length && { children }) }
  })
  if (entries.length > SHOWN)
    nodes.push({ value: `${path}/…`, label: '…', text: `${entries.length - SHOWN} more` })
  return nodes
}
