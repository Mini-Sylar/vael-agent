// What the page and the server share about a screen, without the tool's prose.
export const CATALOG_ID = 'https://vael-ui.dev/a2ui/v1_0/catalog.json'
export const VERSION = '1.0'

/** One data request. The page runs it against the app's API and writes the result at `path`; the model never sees it. */
export interface Query {
  path: string
  source: string
  where?: Record<string, unknown>
  groupBy?: string | string[]
  measures?: { op: 'count' | 'sum' | 'avg' | 'min' | 'max'; field?: string; as: string }[]
  sort?: { field: string; dir?: 'asc' | 'desc' }[]
  limit?: number
}

export interface RenderInput {
  surfaceId: string
  /** This call changes the screen shown: it holds only what is different. */
  update?: boolean
  data?: Record<string, unknown>
  queries?: Query[]
  components: Record<string, unknown>[]
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v)

/** A value in the form A2UI 1.0 reads, when the slip has one meaning: {path} and {call} without their @. */
export function tidyValue(v: unknown): unknown {
  if (Array.isArray(v)) {
    // A template written as a one-item list is the template.
    if (v.length === 1 && isObject(v[0]) && 'componentId' in v[0]) return tidyValue(v[0])
    const out = v.map(tidyValue)
    return out.some((x, i) => x !== v[i]) ? out : v
  }
  if (!isObject(v)) return v
  let changed = false
  const template = typeof v.componentId === 'string'
  const only = Object.keys(v).length === 1
  const entries = Object.entries(v).flatMap(([k, x]): [string, unknown][] => {
    let key = k
    if (k === 'path' && only && typeof x === 'string') key = '@path'
    else if (k === '@path' && template) key = 'path'
    else if (k === 'call' && typeof x === 'string' && !('@call' in v)) key = '@call'
    else if (k === 'returnType' && ('call' in v || '@call' in v)) return ((changed = true), [])
    const value = tidyValue(x)
    if (key !== k || value !== x) changed = true
    return [[key, value]]
  })
  return changed ? Object.fromEntries(entries) : v
}

/** A query with its filters tidied. */
export const tidyQuery = (q: Query): Query => {
  const where = tidyValue(q?.where)
  return where === q?.where ? q : { ...q, where: where as Query['where'] }
}

/** A component as the model means it: its values tidied, and one child read as a list of one. */
export function tidyComponent<T extends Record<string, unknown>>(c: T): T {
  const out = tidyValue(c) as T
  return typeof out.children === 'string' ? { ...out, children: [out.children] } : out
}
