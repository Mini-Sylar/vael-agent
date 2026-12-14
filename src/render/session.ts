// One screen on the page: feeds render_a2ui input into web_core's MessageProcessor while it streams,
// and loads the queries from the app's API. The server checks the call (validateRender) before the model hears back.
import { shallowRef } from 'vue'
import { MessageProcessor, type SurfaceModel } from '@a2ui/web_core/v1_0'
import type { Component } from 'vue'
import { pageCatalog, useAppComponents } from './catalog'
import { CATALOG_ID, VERSION, tidyComponent, type Query, type RenderInput } from '../ids'

export interface ScreenAction {
  name: string
  context: Record<string, unknown>
}

const isBinding = (v: unknown): v is { '@path': string } =>
  !!v &&
  typeof v === 'object' &&
  !Array.isArray(v) &&
  typeof (v as { '@path'?: unknown })['@path'] === 'string'

/** A query's `where` with every {"@path"} replaced by the value it points at. */
function resolve(v: unknown, s: SurfaceModel<any, any>): unknown {
  if (isBinding(v)) return s.dataModel.get(v['@path'])
  if (Array.isArray(v)) return v.map((x) => resolve(x, s))
  if (v && typeof v === 'object')
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, resolve(x, s)]))
  return v
}

/** Every path a `where` follows. */
function bindings(v: unknown): string[] {
  if (isBinding(v)) return [v['@path']]
  if (v && typeof v === 'object') return Object.values(v).flatMap(bindings)
  return []
}

/** Runs one query on the app's server, as the signed-in person: its result, or a promise of it. */
export type LoadQuery = (query: Query) => unknown

/** The playground's loader: POST /api/data. An app passes its own, through its authenticated API. */
const postData: LoadQuery = async (query) => {
  const res = await fetch('/api/data', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(query),
  })
  if (!res.ok) throw new Error(`Query failed: ${res.status}`)
  return (await res.json()).result
}

export interface ScreenOptions {
  /** Runs a query through the app's own API, as the signed-in person. */
  load?: LoadQuery
  /** The app's Vue components for its defineComponents entries, by name. */
  components?: Record<string, Component>
}

export function createScreen(
  onAction: (action: ScreenAction) => void,
  { load: loadQuery = postData, components }: ScreenOptions = {},
) {
  if (components) useAppComponents(components)
  const processor = new MessageProcessor([pageCatalog() as never], (a: any) =>
    onAction({ name: a.name, context: a.context ?? {} }),
  )
  const surface = shallowRef<SurfaceModel<any, any> | null>(null)
  const loading = shallowRef(0)
  let surfaceId: string | null = null
  let sent = new Map<string, string>()
  let ran = new Set<string>()
  let loaded: Query[] = []
  let watches: { unsubscribe(): void }[] = []

  const send = (msg: Record<string, unknown>) =>
    processor.processMessagesWithErrors([{ version: VERSION, ...msg } as never])
  const setData = (path: string, value: unknown) =>
    send({ updateDataModel: { surfaceId, path, value } })

  /** A new surface, unless the call reuses the one shown (then only what changed is sent, and nothing flickers). */
  function open(id: string) {
    if (id === surfaceId) return
    if (surfaceId) send({ deleteSurface: { surfaceId } })
    surfaceId = id
    sent = new Map()
    ran = new Set()
    loaded = []
    watches.forEach((w) => w.unsubscribe())
    watches = []
    send({ createSurface: { surfaceId: id, catalogId: CATALOG_ID } })
    surface.value = processor.getSurface(id) ?? null
  }

  async function load(q: Query) {
    const s = surface.value!
    // Values bound to a path follow the control, at any depth ({"contains": {"@path": "/filters/q"}}).
    const where = resolve(q.where ?? {}, s) as Record<string, unknown>
    let out: unknown
    try {
      out = loadQuery({ ...q, where })
    } catch {
      out = null
    }
    // Rows the page already holds show in the same tick: no empty first frame.
    if (!(out instanceof Promise)) return void setData(q.path, out ?? null)
    loading.value++
    try {
      const result = await out.catch(() => null)
      if (surface.value === s) setData(q.path, result ?? null)
    } finally {
      loading.value--
    }
  }

  function runQueries(queries: Query[]) {
    for (const q of queries) {
      const key = JSON.stringify(q)
      if (ran.has(key) || !q?.path || !q.source) continue
      ran.add(key)
      loaded.push(q)
      const s = surface.value!
      if (s.dataModel.get(q.path) === undefined)
        setData(q.path, q.groupBy || !q.measures?.length ? [] : {})
      void load(q)
      for (const path of bindings(q.where))
        watches.push(s.dataModel.subscribe(path, () => void load(q)))
    }
  }

  /** Feed a call as it streams; `final` once its arguments are complete. */
  function apply(input: Partial<RenderInput>, final = false) {
    if (!input?.surfaceId || (!final && !input.components)) return
    open(input.surfaceId)
    if (input.data && !sent.has('$data')) {
      sent.set('$data', '1')
      for (const [k, v] of Object.entries(input.data))
        if (surface.value!.dataModel.get(`/${k}`) === undefined) setData(`/${k}`, v)
    }
    // Queries are written before components, so data loads while the screen streams in.
    runQueries(
      (input.queries ?? [])
        .slice(0, final ? undefined : -1)
        .concat(input.components ? (input.queries?.slice(-1) ?? []) : []),
    )
    const list = input.components ?? []
    // While streaming, the last component may still be half written.
    for (const raw of final ? list : list.slice(0, -1)) {
      if (!raw || typeof raw.id !== 'string' || typeof raw.component !== 'string') continue
      const c = tidyComponent(raw) as typeof raw & { id: string }
      const json = JSON.stringify(c)
      if (sent.get(c.id) === json) continue
      const res = send({ updateComponents: { surfaceId, components: [c] } }) as unknown[]
      if (!res.length) sent.set(c.id, json)
    }
    if (!final) return
    // Whatever the new list no longer has goes.
    const keep = new Set(list.map((c) => c?.id))
    for (const id of [...sent.keys()])
      if (!id.startsWith('$') && !keep.has(id)) {
        surface.value!.componentsModel.removeComponent(id)
        sent.delete(id)
      }
  }

  return {
    surface,
    loading,
    apply,
    /** Loads every query again, e.g. after an action changed the app's data. */
    refresh: () => loaded.forEach((q) => void load(q)),
    get surfaceId() {
      return surfaceId
    },
  }
}
