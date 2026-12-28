// One screen on the page: feeds render_a2ui input into a Surface while it streams, and loads the
// queries from the app's API. The server checks the call (validateRender) before the model hears back.
import { effectScope, shallowRef, watch, type Component, type EffectScope } from 'vue'
import type { OwnEntries } from '../app'
import { kitOf } from './catalog'
import { isAway } from '../safe'
import { Surface, type ScreenAction } from './surface'
import { screenOf } from '../changes'
import { tell } from '../devtools'
import { tidyComponent, tidyQuery, type Query, type RenderInput } from '../ids'

export type { ScreenAction }

const isBinding = (v: unknown): v is { '@path': string } =>
  !!v &&
  typeof v === 'object' &&
  !Array.isArray(v) &&
  typeof (v as { '@path'?: unknown })['@path'] === 'string'

/** Every path a `where` follows. */
function bindings(v: unknown): string[] {
  if (isBinding(v)) return [v['@path']]
  if (v && typeof v === 'object') return Object.values(v).flatMap(bindings)
  return []
}

/**
 * Runs one query on the app's server, as the signed-in person: its result, or a promise of it.
 * undefined when the app's rows aren't there yet: `refresh` runs it again once they are.
 */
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

interface Running {
  key: string
  q: Query
  /** The newest load: an older one that answers late is ignored. */
  turn: number
  follows?: EffectScope
  /** What it last gave, and the addresses in it, once one is asked for. */
  result?: unknown
  addresses?: Set<string>
}

/** The other sites' addresses in a query's rows: the app put them there, so a picture may load them. */
function addresses(r: Running) {
  if (r.addresses) return r.addresses
  const found = new Set<string>()
  const look = (v: unknown): void => {
    if (typeof v === 'string') {
      if (isAway(v)) found.add(v.trim())
    } else if (v && typeof v === 'object') Object.values(v).forEach(look)
  }
  look(r.result)
  return (r.addresses = found)
}

export interface ScreenOptions {
  /** Runs a query through the app's own API, as the signed-in person. */
  load?: LoadQuery
  /** The app's own components, as its catalog describes them. */
  own?: OwnEntries
  /** The Vue components that draw them, by name. */
  components?: Record<string, Component>
}

export function createScreen(
  onAction: (action: ScreenAction) => unknown,
  { load: loadQuery = postData, own, components }: ScreenOptions = {},
) {
  const kit = kitOf(own, components)
  const surface = shallowRef<Surface | null>(null)
  const loading = shallowRef(0)
  let sent = new Map<string, unknown>()
  // Each data path's query, and the controls it follows.
  let running = new Map<string, Running>()

  /** A new surface, unless the call reuses the one shown (then only what changed is sent, and nothing flickers). */
  function open(id: string) {
    if (id === surface.value?.id) return
    close()
    sent = new Map()
    const s: Surface = new Surface(id, (action) => run(s, action), {
      kit,
      reload(path) {
        const r = running.get(path)
        if (r) void load(r)
      },
      holds: (url) => [...running.values()].some((r) => addresses(r).has(url)),
    })
    surface.value = s
  }
  function close() {
    running.forEach((r) => r.follows?.stop())
    running = new Map()
    if (surface.value) tell({ type: 'close', surface: surface.value })
  }
  async function run(s: Surface, action: ScreenAction) {
    const from = Date.now()
    const done = (error?: string) =>
      tell({
        type: 'action',
        surface: s,
        name: action.name,
        values: action.context,
        ms: Date.now() - from,
        error,
      })
    try {
      await onAction(action)
      done()
    } catch (e) {
      done(String((e as Error)?.message ?? e))
      throw e
    }
  }

  async function load(r: Running) {
    const s = surface.value!
    const { q } = r
    const turn = ++r.turn
    const from = Date.now()
    // Values bound to a path follow the control, at any depth ({"contains": {"@path": "/filters/q"}}).
    const where = s.resolve(q.where ?? {}) as Record<string, unknown>
    let error: string | undefined
    const failed = (e: unknown) => {
      error = String((e as Error)?.message ?? e)
      console.warn(`[vael-agent] ${q.source}: ${error}`)
      return null
    }
    // A failed query that runs again is loading, not still failed.
    if (s.waiting.has(q.path)) s.waiting.set(q.path, 'loading')
    const show = (result: unknown) => {
      if (result === undefined) return
      // Only the newest answer counts: a slow one for an older filter is dropped.
      if (r.turn === turn && running.get(q.path) === r) {
        // Rows from before, or for another filter, would pass for the answer.
        if (error !== undefined) s.waiting.set(q.path, 'failed')
        else {
          r.result = result
          r.addresses = undefined
          s.data.set(q.path, result)
          s.waiting.delete(q.path)
        }
      }
      tell({
        type: 'query',
        surface: s,
        query: { ...q, where },
        rows: Array.isArray(result) ? result.length : null,
        ms: Date.now() - from,
        error,
      })
    }
    let out: unknown
    try {
      out = loadQuery({ ...q, where })
    } catch (e) {
      out = failed(e)
    }
    // Rows the page already holds show in the same tick: no empty first frame.
    if (!(out instanceof Promise)) return show(out)
    loading.value++
    try {
      show(await out.catch(failed))
    } finally {
      loading.value--
    }
  }

  function runQueries(queries: Query[], final: boolean) {
    for (const raw of queries) {
      const q = tidyQuery(raw)
      if (!q?.path || !q.source) continue
      const key = JSON.stringify(q)
      const old = running.get(q.path)
      if (old?.key === key) continue
      old?.follows?.stop()
      const r: Running = { key, q, turn: 0 }
      running.set(q.path, r)
      const s = surface.value!
      const rows = !!q.groupBy || !q.measures?.length
      const now = old && s.data.get(q.path)
      // Nothing of its shape yet: until its answer comes, that is loading, not an empty result.
      if (now === undefined || Array.isArray(now) !== rows) {
        s.data.set(q.path, rows ? [] : {})
        s.waiting.set(q.path, 'loading')
      }
      void load(r)
      const paths = bindings(q.where)
      if (paths.length) {
        r.follows = effectScope(true)
        r.follows.run(() =>
          watch(
            () => paths.map((path) => s.data.read(path)),
            () => void load(r),
          ),
        )
      }
    }
    if (!final) return
    const asked = new Set(queries.map((q) => q?.path))
    for (const [path, r] of running)
      if (!asked.has(path)) {
        r.follows?.stop()
        running.delete(path)
        surface.value?.waiting.delete(path)
      }
  }

  /** The screen's own first values. A later call only writes what it changes: what people typed stays. */
  function seed(v: unknown, path: string, force: boolean, loaded: readonly string[]) {
    // A query's place holds the app's rows, never ones the model made up.
    if (loaded.some((p) => path === p || path.startsWith(`${p}/`))) return
    if (v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length) {
      for (const [k, x] of Object.entries(v))
        seed(x, `${path}/${k.replace(/~/g, '~0').replace(/\//g, '~1')}`, force, loaded)
      return
    }
    const json = JSON.stringify(v)
    const { data } = surface.value!
    if (!path || sent.get(`$${path}`) === json) return
    sent.set(`$${path}`, json)
    if (force || data.get(path) === undefined) data.set(path, v)
  }

  /**
   * Feed a call as it streams; `final` once its arguments are complete.
   * @param previous The calls before it, for one that only holds changes.
   */
  function apply(
    input: Partial<RenderInput>,
    final = false,
    previous: readonly (Partial<RenderInput> | null | undefined)[] = [],
  ) {
    if (!input?.surfaceId || (!final && !input.components && !input.update)) return
    // While streaming, the last key is still being written: the end of its list, or all of it, waits.
    const arrived: Partial<RenderInput> = { ...input }
    const writing = final ? undefined : (Object.keys(input).at(-1) as keyof RenderInput)
    if (writing === 'surfaceId') return
    if (writing === 'data') delete arrived.data
    if (writing === 'components' || writing === 'queries')
      arrived[writing] = (input[writing] as never[] | null)?.slice?.(0, -1)
    const screen = screenOf([...previous, arrived])
    if (!screen) {
      if (final)
        console.warn(
          `[vael-agent] This call changes "${input.surfaceId}", but the calls before it are missing. Give :args every call so far.`,
        )
      return
    }
    open(input.surfaceId)
    const s = surface.value!
    const loaded = (screen.queries ?? []).flatMap((q) =>
      typeof q?.path === 'string' ? q.path : [],
    )
    seed(screen.data ?? {}, '', !!input.update, loaded)
    runQueries(screen.queries ?? [], final)
    const list = screen.components ?? []
    let left = list
    // A part that moved may look like it is inside itself until its old place is updated: those go again.
    for (let before = Infinity; left.length && left.length < before;) {
      before = left.length
      left = left.filter((raw) => {
        if (!raw || typeof raw.id !== 'string' || typeof raw.component !== 'string') return false
        const c = tidyComponent(raw) as typeof raw & { id: string }
        const json = JSON.stringify(c)
        if (sent.get(c.id) === json) return false
        if (!s.put(c)) return true
        sent.set(c.id, json)
        return false
      })
    }
    if (!final) return
    // Whatever the new list no longer has goes.
    const keep = new Set(list.map((c) => c?.id))
    for (const id of [...sent.keys()])
      if (!id.startsWith('$') && !keep.has(id)) {
        s.remove(id)
        sent.delete(id)
      }
  }

  return {
    surface,
    loading,
    apply,
    /** Loads every query again, e.g. after an action changed the app's data. */
    refresh: () => running.forEach((r) => void load(r)),
    /** Stops following the screen's controls. */
    close,
    get surfaceId() {
      return surface.value?.id ?? null
    },
  }
}
