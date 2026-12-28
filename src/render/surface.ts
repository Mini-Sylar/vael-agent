// One screen's state on the page: its components by id and its data, both on Vue refs. The model
// writes A2UI messages and the server checks them with the A2UI library; this draws what arrives,
// so it is forgiving: a prop the catalog doesn't have is left out and the rest still shows.
import { shallowRef, type ShallowRef } from 'vue'
import { DataModel } from './data-model'
import { BASIC_FUNCTIONS, asText, isTrue, parseTemplate, type Json } from './functions'
import { shapes } from './catalog'
import { PART_IMPLEMENTATIONS } from '../parts/functions'

export interface ScreenComponent {
  id: string
  type: string
  props: Record<string, Json>
}
/** A child to draw: its id, and where in the data its relative paths start. */
export interface ChildRef {
  id: string
  basePath: string
}
export interface ScreenAction {
  name: string
  context: Record<string, unknown>
}

/** Rows drawn from one template, at most. */
const MAX_ITEMS = 10_000
const join = (base: string, path: string) => `${base === '/' ? '' : base}/${path}`
const isTemplate = (v: Json): v is { componentId: string; path: string } =>
  !!v && typeof v === 'object' && typeof v.componentId === 'string'

const live = new WeakMap<object, boolean>()
/** Whether a value holds a binding or a call, at any depth. */
export function isLive(v: Json): boolean {
  if (v === null || typeof v !== 'object') return false
  let known = live.get(v)
  if (known === undefined) {
    known = Array.isArray(v)
      ? v.some(isLive)
      : Object.entries(v).some(([k, x]) => k.startsWith('@') || isLive(x))
    live.set(v, known)
  }
  return known
}
const templates = new WeakMap<object, Json[]>()

export class Surface {
  data = new DataModel()
  private components = new Map<string, ShallowRef<ScreenComponent | null>>()
  constructor(
    public id: string,
    private act: (action: ScreenAction) => void,
  ) {}

  /** The component with this id, tracked: null until it arrives. */
  component(id: string) {
    let ref = this.components.get(id)
    if (!ref) this.components.set(id, (ref = shallowRef(null)))
    return ref
  }
  /** Adds or replaces a component. False when it can't be drawn: an unknown name, or one inside itself. */
  put({ id, component: type, ...props }: Record<string, Json>) {
    if (!shapes()[type] || this.loops(id, type, props)) return false
    this.component(id).value = { id, type, props }
    return true
  }
  remove(id: string) {
    this.component(id).value = null
  }

  /** The ids a component always draws. A template over its own item's data ends with the data. */
  private childIds(type: string, props: Record<string, Json>): string[] {
    const { child = [], children = [] } = shapes()[type] ?? {}
    return [...child, ...children].flatMap((k) => {
      const v = props[k]
      if (isTemplate(v)) return String(v.path).startsWith('/') ? [v.componentId] : []
      return v == null ? [] : v
    })
  }
  private loops(id: string, type: string, props: Record<string, Json>) {
    const seen = new Set<string>()
    const next = this.childIds(type, props)
    for (let at; (at = next.pop()) !== undefined;) {
      if (at === id) return true
      if (seen.has(at)) continue
      seen.add(at)
      const c = this.components.get(at)?.value
      if (c) next.push(...this.childIds(c.type, c.props))
    }
    return false
  }

  /** A path as the component at `base` means it: absolute, or from its own item. */
  path(path: string, base: string) {
    return path.startsWith('/') ? path : path === '' || path === '.' ? base : join(base, path)
  }

  /** A value with its bindings read and its calls run; what it read is tracked. */
  resolve(v: Json, base = '/'): any {
    if (!isLive(v)) return v
    if (Array.isArray(v)) return v.map((x) => this.resolve(x, base))
    if (typeof v['@path'] === 'string') return this.data.read(this.path(v['@path'], base))
    if (typeof v['@call'] === 'string') return this.call(v, base)
    return Object.fromEntries(
      Object.entries(v).map(([k, x]) => [k.replace(/^@@/, '@'), this.resolve(x, base)]),
    )
  }

  private call(v: Json, base: string): unknown {
    const name: string = v['@call']
    const raw = v.args ?? {}
    try {
      if (name === '@index')
        return Number(base.split('/').pop()) + Number(this.resolve(raw.offset, base) ?? 0)
      if (name === 'formatString') {
        const text = raw.value
        if (typeof text !== 'string') return asText(this.resolve(text, base))
        let parts = templates.get(raw)
        if (!parts) templates.set(raw, (parts = parseTemplate(text)))
        return parts.map((p) => asText(this.resolve(p, base))).join('')
      }
      const args = this.resolve(raw, base)
      const own = Object.hasOwn(PART_IMPLEMENTATIONS, name)
      if (!own && !Object.hasOwn(BASIC_FUNCTIONS, name)) throw new Error('no such function')
      return own
        ? PART_IMPLEMENTATIONS[name]!(args, {
            set: (path, value) => this.data.set(this.path(path, base), value),
          })
        : BASIC_FUNCTIONS[name]!(args)
    } catch (e) {
      console.warn(`[vael-agent] ${name}: ${(e as Error).message}`)
      return undefined
    }
  }

  /** What an action does when it runs: a page function, or an event for the app. */
  run(action: Json, base: string) {
    if (action?.functionCall) this.resolve(action.functionCall, base)
    else if (action?.event?.name)
      this.act({
        name: action.event.name,
        context: this.resolve(action.event.context ?? {}, base),
      })
  }

  /**
   * A component's props in two halves: what never changes on its own (actions, v-model setters,
   * plain values), and a function that reads the rest, tracked.
   */
  bind(c: ScreenComponent, base: string) {
    const shape = shapes()[c.type]!
    const fixed: Record<string, unknown> = {}
    const reads: [string, () => unknown][] = []
    const plain = (k: string, map = (v: unknown) => v) => {
      const v = c.props[k]
      if (v === undefined) return
      if (isLive(v)) reads.push([k, () => map(this.resolve(v, base))])
      else fixed[k] = map(v)
      if (typeof v?.['@path'] === 'string') {
        const to = this.path(v['@path'], base)
        fixed[`set${k[0]!.toUpperCase()}${k.slice(1)}`] = (x: unknown) => this.data.set(to, x)
      }
    }
    shape.value.forEach((k) => plain(k))
    shape.boolean?.forEach((k) => plain(k, isTrue))
    for (const k of shape.action ?? [])
      if (c.props[k] && typeof c.props[k] === 'object') fixed[k] = () => this.run(c.props[k], base)
    for (const k of shape.child ?? []) if (c.props[k] != null) fixed[k] = c.props[k]
    for (const k of shape.children ?? []) {
      const v = c.props[k]
      if (!isTemplate(v)) {
        if (v != null) fixed[k] = v
        continue
      }
      const list = this.path(String(v.path), base)
      reads.push([
        k,
        (): ChildRef[] => {
          const items = this.data.read(list)
          return Array.isArray(items)
            ? items
                .slice(0, MAX_ITEMS)
                .map((_, i) => ({ id: v.componentId, basePath: join(list, String(i)) }))
            : []
        },
      ])
    }
    return {
      fixed,
      read: () => Object.fromEntries(reads.map(([k, value]) => [k, value()])),
    }
  }
}
