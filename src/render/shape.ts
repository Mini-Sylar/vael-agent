// What the page needs to know about a catalog entry: each prop's kind, and nothing the model reads.
// The generator writes these for vael-ui; an app's own components are read the same way.

/** Prop names by kind. `value` holds everything that is plain data or a binding. */
export interface Shape {
  value: string[]
  boolean?: string[]
  action?: string[]
  /** One component id, or a list of them: they fill a slot. */
  child?: string[]
  children?: string[]
  /** `trigger` holds the components that open this one. */
  opens?: true
  /** Date props: ISO strings in the data, Dates on the component. */
  dates?: string[]
  /** The prop that names a group of lists, and the composable that makes its handle. */
  group?: { prop: string; composable: string }
  /** The v-model prop whose update runs `onChange`, for components with no change event. */
  change?: string
}

const KIND: Record<string, 'boolean' | 'action' | 'child' | 'children'> = {
  DynamicBoolean: 'boolean',
  Action: 'action',
  Child: 'child',
  ChildList: 'children',
}

export function shapeOf(entry: { properties: Record<string, any> }): Shape {
  const shape: Shape = { value: [] }
  for (const [name, p] of Object.entries(entry.properties)) {
    if (name === 'component') continue
    ;(shape[KIND[p.$ref?.split('/').pop()] ?? 'value'] ??= []).push(name)
    if (p['x-opens']) shape.opens = true
    if (p['x-date']) (shape.dates ??= []).push(name)
    if (p['x-group']) shape.group = { prop: name, composable: p['x-group'] }
    if (name === 'onChange' && p['x-change']) shape.change = p['x-change']
  }
  return shape
}
