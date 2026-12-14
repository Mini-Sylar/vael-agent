// An app's own components in the catalog: its timeline, its board, its booking row. The model picks them
// like any vael-ui component, and the app's real component draws them, with everything it already does.
// Call defineComponents in a file both the server and the page import; the page then passes the Vue
// components to createScreen.
import { action, bool, ids, num, oneOf, part, str, value } from './parts/props'

/** The kinds of prop the model can set. Each takes a description the model reads. */
export const prop = {
  string: str,
  number: num,
  boolean: bool,
  /** Any JSON value, or a binding: {"@path": "/view/space"}. */
  value,
  /** An action the component runs: an app action ({"event": …}) or a page function. */
  action,
  /** Child components, by id. */
  children: ids,
  oneOf,
}

export interface AppComponent {
  /** What it shows and when to use it: the model reads this to pick it. */
  description: string
  props: Record<string, object>
  required?: string[]
}

type Entry = ReturnType<typeof part>
const defined: Record<string, Entry> = {}
let version = 0

/**
 * Adds the app's components to the catalog. Names must not clash with vael-ui's.
 * @example
 * defineComponents({
 *   SpaceTimeline: {
 *     description: "A space's bookings on a timeline; drag to reschedule.",
 *     props: { spaceId: prop.string('The space.') },
 *     required: ['spaceId'],
 *   },
 * })
 */
export function defineComponents<const T extends Record<string, AppComponent>>(components: T): T {
  for (const [name, c] of Object.entries(components)) {
    if (!/^[A-Z][A-Za-z0-9]*$/.test(name))
      throw new Error(`vael-agent: "${name}" must be a PascalCase component name.`)
    defined[name] = part(c.description, c.props, c.required)
  }
  version++
  return components
}

/** The app's entries, and a number that changes whenever they do (so catalogs know to rebuild). */
export const appComponents = () => ({
  entries: defined as Readonly<Record<string, Entry>>,
  version,
})

/** A catalog document with the app's components added. */
export function withAppComponents<D extends { components: object }>(doc: D): D {
  const names = Object.keys(defined).filter((n) => n in doc.components)
  if (names.length) throw new Error(`vael-agent: ${names.join(', ')} already in the catalog.`)
  return { ...doc, components: { ...doc.components, ...defined } }
}
