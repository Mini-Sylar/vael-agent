// One generic bridge for every component: the Surface resolves the props, this maps them onto Vue.
// setX → onUpdate:x (v-model), action closures → listeners, structural props → slots. No per-component code.
// Plain data out, so the vdom and the Vapor A2uiNode draw it with the same template.
import {
  computed,
  inject,
  onErrorCaptured,
  provide,
  ref,
  shallowRef,
  watch,
  type Component,
  type InjectionKey,
} from 'vue'
import { registry, shapes } from './catalog'
import { groupHandle } from './groups'
import { BASE_PATH } from './keys'
import type { ChildRef, Surface } from './surface'
import { columnDigits, isCode, words } from './text'

export interface Child {
  id: string
  basePath: string
  key: string
}
/** A slot to fill: plain text, the children listed, or a template drawn per item. */
export interface SlotView {
  name: string
  text?: string
  children?: Child[]
  template?: string
  /** What the model left out: a table cell (CellValue) or an empty table's text (NoRows). */
  own?: 'cell' | 'empty'
  /** Decimals each number in this column shows. */
  digits?: number
}
export type NodeView =
  | { kind: 'pending' }
  | { kind: 'failed'; message: string }
  | { kind: 'none' }
  | {
      kind: 'component'
      impl: Component
      props: Record<string, unknown>
      slots: SlotView[]
      /** Children that open this component (Dialog, Popover) when clicked. */
      trigger: Child[] | null
    }

export interface RenderError {
  id: string
  component: string | null
  message: string
}
const renderErrorListeners = new Set<(e: RenderError) => void>()
/** Hears every component that failed to draw, e.g. to tell the model. Returns a function that stops listening. */
export function onRenderError(listener: (e: RenderError) => void) {
  renderErrorListeners.add(listener)
  return () => void renderErrorListeners.delete(listener)
}
/** A table's rows, for its columns to see what they hold. */
const ROWS: InjectionKey<() => unknown> = Symbol('a2-rows')
const NUMERIC = { th: 'a2-number', td: 'a2-number' }

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/
const isoDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
/** "2026-12-07" (also inside {start, end}) as a local Date. */
function toDates(v: unknown): unknown {
  if (typeof v === 'string') {
    const m = ISO_DAY.exec(v)
    if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
    const t = Date.parse(v)
    return Number.isNaN(t) ? v : new Date(t)
  }
  if (v && typeof v === 'object' && !(v instanceof Date) && !Array.isArray(v))
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toDates(x)]))
  return v
}
/** A Date (also inside {start, end}) as "2026-12-07". */
function fromDates(v: unknown): unknown {
  if (v instanceof Date) return isoDay(v)
  if (v && typeof v === 'object' && !Array.isArray(v))
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fromDates(x)]))
  return v
}

/** The JSON Pointer of `target` inside `root`, by identity: how a per-item slot finds the row it draws. */
function pathOf(root: unknown, target: object, at = ''): string | null {
  if (root === target) return at || '/'
  if (!root || typeof root !== 'object') return null
  for (const [k, v] of Object.entries(root)) {
    if (v && typeof v === 'object') {
      const found = pathOf(v, target, `${at}/${k}`)
      if (found) return found
    }
  }
  return null
}

export interface NodeProps {
  surface: Surface
  id: string
  basePath: string
}

export function useNode(props: NodeProps) {
  // null until the component arrives: a child can stream in after its parent.
  const component = computed(() => props.surface.component(props.id).value)
  const type = computed(() => component.value?.type ?? null)
  const bound = computed(() =>
    component.value ? props.surface.bind(component.value, props.basePath) : null,
  )
  const snap = computed<Record<string, any>>(() =>
    bound.value ? { ...bound.value.fixed, ...bound.value.read() } : {},
  )
  provide(BASE_PATH, () => props.basePath)
  const rows = inject(ROWS, null)
  provide(ROWS, () => (type.value === 'DataTable' ? snap.value.data : undefined))
  // Open state for a component opened by its page-wired trigger.
  const open = ref(false)
  // A component that throws while drawing is replaced by a notice; the rest of the screen stays.
  const failed = shallowRef<string | null>(null)
  onErrorCaptured((e) => {
    const message = String((e as Error)?.message ?? e)
    failed.value = `${type.value ?? 'Component'} "${props.id}" could not be shown: ${message}`
    if (renderErrorListeners.size)
      renderErrorListeners.forEach((l) => l({ id: props.id, component: type.value, message }))
    else console.warn(`[vael-agent] ${failed.value}`)
    return false
  })
  // New props or data: it gets another try.
  watch(snap, () => (failed.value = null))

  // A list in a named group joins that group's handle, so items drag between its lists.
  const groupOf = () => {
    const spec = type.value ? shapes()[type.value]?.group : undefined
    const name = spec && snap.value[spec.prop]
    return spec && typeof name === 'string' ? { ...spec, name } : null
  }
  const groupId = () => (snap.value.groupId as string | undefined) ?? props.id
  watch(
    () => {
      const g = groupOf()
      return g ? `${g.composable}:${g.name}:${groupId()}` : ''
    },
    (key, _, onCleanup) => {
      const g = groupOf()
      if (!key || !g) return
      const leave = groupHandle(props.surface, g.composable, g.name).join(groupId(), {
        items: () => snap.value.items,
        setItems: () => snap.value.setItems,
        itemKey: () => snap.value.itemKey ?? 'id',
        received: (move) => {
          props.surface.data.set('/event', move)
          ;(snap.value.onTransfer as (() => void) | undefined)?.()
        },
      })
      onCleanup(leave)
    },
    { immediate: true },
  )

  // A slot whose scope is plain values (a day cell's date) gets them written under this node,
  // so relative paths in its template read them. Dates become "2026-12-07".
  const scopes = new Map<string, string>()
  const scopePath = (scope: Record<string, unknown>) => {
    const plain = Object.fromEntries(
      Object.entries(scope)
        .filter(
          ([, x]) => x == null || /^(string|number|boolean)$/.test(typeof x) || x instanceof Date,
        )
        .map(([k, x]) => [k, x instanceof Date ? isoDay(x) : x]),
    )
    const key = JSON.stringify(plain)
    let path = scopes.get(key)
    if (!path) {
      path = `/$slots/${props.id.replace(/\W/g, '_')}/${scopes.size}`
      scopes.set(key, path)
      props.surface.data.set(path, plain)
    }
    return path
  }
  /** Where a per-item template reads: the row the slot hands over, or the slot's own values. */
  const itemPath = (scope: Record<string, unknown> | undefined) => {
    const root = props.surface.data.get('/')
    const item = Object.values(scope ?? {}).find(
      (x) => x && typeof x === 'object' && pathOf(root, x),
    )
    return item ? pathOf(root, item as object)! : scopePath(scope ?? {})
  }
  const child = (r: string | ChildRef, base: string): Child =>
    typeof r === 'string'
      ? { id: r, basePath: base, key: `${r}@${base}` }
      : { id: r.id, basePath: r.basePath, key: `${r.id}@${r.basePath}` }
  const children = (refs: unknown) =>
    (Array.isArray(refs) ? refs : refs ? [refs] : []).map((r) =>
      child(r as string | ChildRef, props.basePath),
    )

  const view = computed<NodeView>(() => {
    const name = type.value
    if (!name) return { kind: 'pending' }
    if (failed.value) return { kind: 'failed', message: failed.value }
    const impl = registry.components[name]
    if (!impl) return { kind: 'none' }
    const shape = shapes()[name]!
    const slotsSpec = registry.slots[name] ?? {}
    const p: Record<string, unknown> = {}
    const slots: SlotView[] = []
    const s = snap.value
    for (const [k, v] of Object.entries(s)) {
      if (v === undefined) continue
      const spec = slotsSpec[k]
      if (spec) {
        slots.push(
          spec.perItem
            ? { name: spec.slot, template: v as string }
            : { name: spec.slot, children: children(v) },
        )
        continue
      }
      if (/^set[A-Z]/.test(k) && typeof v === 'function') {
        p[`onUpdate:${k[3]!.toLowerCase()}${k.slice(4)}`] = v
        continue
      }
      if (/^on[A-Z]/.test(k) && typeof v === 'function') {
        // What the event sent is at /event while the action resolves its context.
        p[k] = (...args: unknown[]) => {
          props.surface.data.set('/event', args.length > 1 ? args : (args[0] ?? null))
          ;(v as () => unknown)()
        }
        continue
      }
      p[k] = v
    }
    // An empty table says so; a blank box reads as broken.
    if (name === 'DataTable' && !s.empty) slots.push({ name: 'empty', own: 'empty' })
    // A Record of "/booking/0" with no such row: its list tells "none" from "still loading".
    if (name === 'Record' && s.item == null) {
      const path = (component.value?.props.item as { '@path'?: string } | undefined)?.['@path']
      const list = path?.endsWith('/0') && props.surface.data.read(path.slice(0, -2))
      if (Array.isArray(list)) p.item = list
    }
    if (name === 'TableColumn' && s.field) {
      // Numbers line up on their last digit, header included.
      const digits = columnDigits(rows?.(), s.field)
      const cell = s.cellTemplate && props.surface.component(s.cellTemplate).value?.type
      if (digits != null && (!cell || cell === 'Text')) p.ui = NUMERIC
      // With no cell template its values still read well (dates, codes as Tags).
      if (!cell) slots.push({ name: 'cell', own: 'cell', digits: digits ?? undefined })
    }
    // Dates: "2026-12-07" in the data model, a Date on the component, and back on update.
    for (const k of shape.dates ?? []) {
      if (k in p) p[k] = toDates(p[k])
      const set = p[`onUpdate:${k}`] as ((v: unknown) => void) | undefined
      if (set) p[`onUpdate:${k}`] = (v: unknown) => set(fromDates(v))
    }
    // onChange on a component with no change event: runs once the new value is in the data model.
    const changes = shape.change
    if (changes && p.onChange) {
      const run = p.onChange as (v: unknown) => void
      const set = p[`onUpdate:${changes}`] as ((v: unknown) => void) | undefined
      p[`onUpdate:${changes}`] = (v: unknown) => {
        set?.(v)
        run(v)
      }
      delete p.onChange
    }
    // A2UI's weight: this child's share of the free space in its Row or Column.
    if (typeof p.weight === 'number') {
      p.style = { flex: `${p.weight} 1 0` }
      p.class = 'a2-weighted'
    }
    delete p.weight
    const group = groupOf()
    if (group) {
      p[group.prop] = groupHandle(props.surface, group.composable, group.name).handle
      p.groupId = groupId()
      delete p.onTransfer
    }
    // A label bound to an empty value (a booking with no package): no empty chip.
    if (
      registry.textSlot.has(name) &&
      'text' in s &&
      (p.text == null || p.text === '') &&
      !slots.length &&
      p.icon == null &&
      p.count == null &&
      !p.dot
    )
      return { kind: 'none' }
    if (registry.textSlot.has(name) && p.text != null) {
      // A code bound straight to a label reads as words, as in a table.
      const raw = String(p.text)
      const text = name === 'Tag' && isCode(raw) ? words(raw) : raw
      delete p.text
      if (!slots.some((x) => x.name === 'default')) slots.push({ name: 'default', text })
    }
    let trigger: Child[] | null = null
    if (shape.opens && s.trigger) {
      delete p.trigger
      trigger = children(s.trigger)
      p.open = open.value
      p['onUpdate:open'] = (v: boolean) => (open.value = v)
    }
    return { kind: 'component', impl, props: p, slots, trigger }
  })

  return { view, itemPath, openTrigger: () => (open.value = true) }
}
