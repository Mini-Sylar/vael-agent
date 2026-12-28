// For each catalog name, the Vue component that draws it and which props fill which slots. Nothing here knows a vael-ui component by name.
import type { Component } from 'vue'
import vaelUi from '../generated/vael-catalog.page.json'
import { NONE, type OwnEntries } from '../app'
import { shapeOf, type Shape } from './shape'

const kebab = (s: string) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)

export interface SlotSpec {
  slot: string
  perItem: boolean
}
export interface Registry {
  components: Record<string, Component>
  /** Structural props → the slot they fill. */
  slots: Record<string, Record<string, SlotSpec>>
  /** Components whose `text` prop fills the default slot. */
  textSlot: Set<string>
}

const slotName = (prop: string) =>
  prop === 'children' ? 'default' : kebab(prop.replace(/(Template|Slot)$/, ''))

export const registry: Registry = {
  // vael-ui's, by name; vael-agent's own (layout and parts); both come from the build in use (useLibrary).
  components: {},
  slots: {},
  textSlot: new Set(),
}

// A2UI's layout parts, which aren't in the generated catalog.
const BOX = ['justify', 'align', 'weight']
const LAYOUT: Record<string, Shape> = {
  Row: { value: BOX, children: ['children'] },
  Column: { value: BOX, children: ['children'] },
  List: { value: [...BOX, 'direction'], children: ['children'] },
  Text: { value: ['text', 'variant', 'weight'] },
  Divider: { value: ['axis', 'weight'] },
  Image: { value: ['url', 'description', 'fit', 'variant', 'weight'] },
}
const known: Record<string, Shape> = {}
/** What a shape's slots are, and whether its `text` fills the default one. */
function slotsOf(shape: Shape) {
  const slots: Record<string, SlotSpec> = {}
  for (const prop of [...(shape.child ?? []), ...(shape.children ?? [])])
    if (!(shape.opens && prop === 'trigger'))
      slots[prop] = { slot: slotName(prop), perItem: prop.endsWith('Template') }
  return slots
}
const takesText = (shape: Shape, slots: Record<string, SlotSpec>) =>
  !!slots.children && shape.value.includes('text')
function add(entries: Record<string, Shape>) {
  Object.assign(known, entries)
  for (const [name, shape] of Object.entries(entries)) {
    const slots = (registry.slots[name] = slotsOf(shape))
    if (takesText(shape, slots)) registry.textSlot.add(name)
  }
}
add(LAYOUT)
add(vaelUi as Record<string, Shape>)

/** Everything one screen can draw: vael-ui's components, vael-agent's, and this app's own. */
export interface Kit {
  shape(name: string): Shape | undefined
  /** The app's own, not vael-ui's or vael-agent's. */
  own(name: string): boolean
  component(name: string): Component | undefined
  slots(name: string): Record<string, SlotSpec>
  /** Its `text` prop fills the default slot. */
  textSlot(name: string): boolean
}
/** @param components The app's Vue components, under the names in its catalog. */
export function kitOf(own: OwnEntries = NONE, components: Record<string, Component> = {}): Kit {
  for (const name of Object.keys(components))
    if (!Object.hasOwn(own, name))
      throw new Error(
        `vael-agent: ${name} is not in defineCatalog's components, so the model can't use it.`,
      )
  const mine = new Map(
    Object.entries(own).map(([name, entry]) => {
      const shape = shapeOf(entry)
      const slots = slotsOf(shape)
      return [name, { shape, slots, text: takesText(shape, slots) }]
    }),
  )
  return {
    own: (name) => mine.has(name),
    shape: (name) =>
      mine.get(name)?.shape ?? (Object.hasOwn(known, name) ? known[name] : undefined),
    component: (name) => (mine.has(name) ? components[name] : registry.components[name]),
    slots: (name) => mine.get(name)?.slots ?? registry.slots[name] ?? {},
    textSlot: (name) => mine.get(name)?.text ?? registry.textSlot.has(name),
  }
}

// vael-ui's composables the screens call by name (useSortableGroup), from the build in use.
export let library: Record<string, unknown> = {}

type Load = () => Promise<unknown>
const loads: Record<string, Load> = {}
const loading = new Map<string, Promise<unknown>>()
const load = (name: string) => {
  let p = loading.get(name)
  if (!p) {
    // Once loaded, later screens render the component itself, with no wait.
    p = loads[name]!().then(
      (m) => (registry.components[name] = (m as { default: Component }).default),
    )
    loading.set(name, p)
  }
  return p
}

/**
 * The build in use (vdom or Vapor) sets this once, before any screen: one loader per vael-ui
 * component, its async-component wrapper, the composables, and vael-agent's own components.
 */
export function useLibrary(
  loaders: Record<string, Load>,
  lazy: (load: Load) => object,
  composables: Record<string, unknown>,
  local: Record<string, Component>,
) {
  library = composables
  Object.assign(loads, loaders)
  for (const name of Object.keys(loaders))
    if (!(name in local)) registry.components[name] = lazy(() => load(name)) as Component
  Object.assign(registry.components, local)
}

// vael-ui's components that vael-agent's own parts draw with, so they arrive with the screen.
const DRAWS: Record<string, string[]> = {
  Record: ['Tag', 'Avatar'],
  Agenda: ['Tag', 'Avatar'],
  Activity: ['Tag', 'Avatar'],
  Compare: ['Tag', 'Avatar'],
  Ranking: ['Avatar'],
  DataTable: ['Tag'],
}
/** Starts downloading the vael-ui components a screen names, before it renders them. */
export function preload(names: Iterable<string>) {
  const all = new Set([...names].flatMap((name) => [name, ...(DRAWS[name] ?? [])]))
  return Promise.all(
    [...all].filter((name) => name in loads).map((name) => load(name).catch(() => {})),
  )
}
