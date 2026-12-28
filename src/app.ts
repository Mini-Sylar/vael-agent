// An app's own components in the catalog: its timeline, its board, its booking row. The model picks them
// like any vael-ui component, and the app's real component draws them, with everything it already does.
// Each catalog keeps its own, so two assistants on one server never see each other's.
import type { CatalogComponent, PropKind, PropOptions } from './defineCatalog'
import { bool, ids, num, oneOf, part, ref, str, value } from './parts/props'

/** An app's components as catalog entries, by name. */
export type OwnEntries = Readonly<Record<string, ReturnType<typeof part>>>
export const NONE: OwnEntries = {}

const propSchema = (prop: PropKind | PropOptions): object => {
  const options = (typeof prop === 'string' || Array.isArray(prop) ? { type: prop } : prop) as {
    type: PropKind
    description?: string
    min?: number | string
    max?: number | string
  }
  const { type, description = '', min, max } = options
  // What A2UI's own kinds can't say; the prompt and the check read these.
  const limits = {
    ...(min == null ? {} : { 'x-min': min }),
    ...(max == null ? {} : { 'x-max': max }),
  }
  if (typeof type !== 'string') return oneOf([...type], description)
  if (type === 'number') return { ...num(description), ...limits }
  if (type === 'date') return { ...str(description), ...limits, 'x-date': true }
  if (type === 'boolean') return bool(description)
  if (type === 'value') return value(description)
  if (type === 'action') return ref('Action', description)
  if (type === 'children') return ids(description)
  return str(description)
}

const made = new WeakMap<object, OwnEntries>()
/** The catalog entries of a catalog's `components`, made once. */
export function ownEntries(components: Record<string, CatalogComponent>): OwnEntries {
  let entries = made.get(components)
  if (!entries) {
    for (const name of Object.keys(components))
      if (!/^[A-Z][A-Za-z0-9]*$/.test(name))
        throw new Error(`vael-agent: "${name}" must be a PascalCase component name.`)
    entries = Object.fromEntries(
      Object.entries(components).map(([name, c]) => [
        name,
        part(
          c.description,
          Object.fromEntries(Object.entries(c.props).map(([p, k]) => [p, propSchema(k)])),
          [...(c.required ?? [])],
        ),
      ]),
    )
    made.set(components, entries)
  }
  return entries
}

/** A catalog document with the app's components added. */
export function withOwn<D extends { components: object }>(doc: D, own: OwnEntries): D {
  const names = Object.keys(own).filter((n) => n in doc.components)
  if (names.length) throw new Error(`vael-agent: ${names.join(', ')} already in the catalog.`)
  return { ...doc, components: { ...doc.components, ...own } }
}
