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
  data?: Record<string, unknown>
  queries?: Query[]
  components: Record<string, unknown>[]
}

const isTemplate = (v: unknown) =>
  !!v && typeof v === 'object' && !Array.isArray(v) && 'componentId' in v && 'path' in v

/** A template written as a one-item list, [{componentId, path}], read as the template it means. */
export function tidyComponent<T extends Record<string, unknown>>(c: T): T {
  let out: T | null = null
  for (const [k, v] of Object.entries(c))
    if (Array.isArray(v) && v.length === 1 && isTemplate(v[0]))
      (out ??= { ...c })[k as keyof T] = v[0]
  return out ?? c
}
