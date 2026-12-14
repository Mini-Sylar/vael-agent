// For each catalog name, the Vue component that draws it and which props fill which slots. Nothing here knows a vael-ui component by name.
import type { Component } from 'vue'
import doc from '../generated/vael-catalog.page.json'
import { buildCatalog } from '../catalog-build'
import { appComponents, withAppComponents } from '../app'

type Entry = {
  properties: Record<
    string,
    {
      $ref?: string
      'x-opens'?: boolean
      'x-group'?: string
      'x-date'?: boolean
      'x-change'?: string
    }
  >
}
const all = doc.components as Record<string, Entry>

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
  /** Components with a page-wired `trigger` that opens them. */
  opens: Set<string>
  /** Date props: ISO strings in the data model, Dates on the component. */
  dates: Record<string, Set<string>>
  /** Props that name a group of lists, and the composable that makes its handle. */
  groups: Record<string, { prop: string; composable: string }>
  /** The v-model prop whose update runs `onChange` (components with no change event of their own). */
  changes: Record<string, string>
}

const slotName = (prop: string) =>
  prop === 'children' ? 'default' : kebab(prop.replace(/(Template|Slot)$/, ''))

export const registry: Registry = {
  // vael-ui's, by name; vael-agent's own (layout and parts); both come from the build in use (useLibrary).
  components: {},
  slots: {},
  textSlot: new Set(),
  opens: new Set(),
  dates: {},
  groups: {},
  changes: {},
}
/** Reads each entry's slots, dates, triggers and groups into the registry. */
function addEntries(entries: Record<string, Entry>) {
  for (const [name, entry] of Object.entries(entries)) {
    const slots: Record<string, SlotSpec> = {}
    for (const [prop, s] of Object.entries(entry.properties))
      if (/\/Child(List)?$/.test(s.$ref ?? '') && !s['x-opens'])
        slots[prop] = { slot: slotName(prop), perItem: prop.endsWith('Template') }
    if (entry.properties.trigger?.['x-opens']) registry.opens.add(name)
    const change = entry.properties.onChange?.['x-change']
    if (change) registry.changes[name] = change
    for (const [prop, s] of Object.entries(entry.properties))
      if (s['x-group']) registry.groups[name] = { prop, composable: s['x-group'] }
    registry.slots[name] = slots
    const dates = Object.keys(entry.properties).filter((k) => entry.properties[k]!['x-date'])
    if (dates.length) registry.dates[name] = new Set(dates)
    if (slots.children && entry.properties.text) registry.textSlot.add(name)
  }
}
addEntries(all)

let built: { version: number; catalog: ReturnType<typeof buildCatalog> } | null = null
/** The page's catalog: the same shapes as the server's, without the prose, plus the app's components. */
export function pageCatalog() {
  const { version, entries } = appComponents()
  if (built?.version !== version) {
    addEntries(entries as unknown as Record<string, Entry>)
    built = { version, catalog: buildCatalog(withAppComponents(doc)) }
  }
  return built.catalog
}

/** The app's Vue components for its catalog entries (see defineComponents). */
export function useAppComponents(components: Record<string, Component>) {
  const { entries } = appComponents()
  for (const name of Object.keys(components))
    if (!(name in entries))
      throw new Error(
        `vael-agent: ${name} has no defineComponents entry, so the model can't use it.`,
      )
  Object.assign(registry.components, components)
}

for (const name of ['Row', 'Column', 'List', 'Text', 'Divider', 'Image'])
  registry.slots[name] = { children: { slot: 'default', perItem: false } }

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

/** Starts downloading the vael-ui components a screen names, before it renders them. */
export function preload(names: Iterable<string>) {
  return Promise.all(
    [...names].filter((name) => name in loads).map((name) => load(name).catch(() => {})),
  )
}
