<template>
  <A2uiNode
    v-if="screen.surface.value"
    :key="screen.surface.value.id"
    :surface="screen.surface.value"
    id="root"
  />
</template>

<script
  setup
  lang="ts"
  generic="S extends Record<string, CatalogSource>, A extends Record<string, string>"
>
// One screen the model wrote: its arguments as they stream, rendered with vael-ui and your components.
// Each query reads rows from your own API call; after an action runs, the data loads again.
import { computed, isReactive, onScopeDispose, watch, type Component } from 'vue'
import { readCall, screenOf } from '../changes'
import type { CatalogSource, Catalog } from '../defineCatalog'
import { tell } from '../devtools'
import { ownEntries } from '../app'
import { createScreen } from '../render/session'
import { preload } from '../render/catalog'
import { parsePartial } from '../render/partial'
import { queryRows, type Row } from '../data'
import type { RenderInput } from '../ids'
import A2uiNode from './A2uiNode.vue'

// Any row shape: your own interfaces, not just plain records.
type Rows = readonly object[] | null | undefined
type Args = string | object | null | undefined
type Load = Rows | ((query: { where: Record<string, unknown> }) => Rows | Promise<Rows>)

const props = defineProps<{
  /** From defineCatalog. */
  catalog: Catalog<S, A>
  /**
   * The tool call's arguments: the JSON text as it streams in, or the parsed object. For a call that
   * changes an earlier screen, a list: every call's arguments up to this one, oldest first.
   */
  args: Args | readonly Args[]
  /**
   * Each source's rows: an array, or a function that loads them with your API client. An array that is
   * still undefined or null is loading, and the screen shows that; pass [] for none.
   */
  data: { [K in keyof S]: Load }
  /** Your Vue components, under the names given to defineCatalog. */
  components?: Record<string, Component>
  /** Runs an action from the screen. The screen's data loads again once it resolves. */
  onAction?: (name: Extract<keyof A, string>, values: Record<string, any>) => unknown
}>()

const screen = createScreen(
  async ({ name, context }) => {
    // The model wrote the name, so only the ones the app listed reach its code.
    if (!Object.hasOwn(props.catalog.actions, name))
      return console.warn(`[vael-agent] "${name}" isn't one of the catalog's actions.`)
    await props.onAction?.(name as Extract<keyof A, string>, context)
    screen.refresh()
  },
  {
    own: ownEntries(props.catalog.components),
    components: props.components,
    load(query) {
      if (!Object.hasOwn(props.catalog.sources, query.source))
        throw new Error(`there is no source "${query.source}"`)
      const source = props.data[query.source as keyof S] as Load
      const rows = typeof source === 'function' ? source({ where: query.where ?? {} }) : source
      const { fields } = props.catalog.sources[query.source as keyof S]!
      const run = (r: Rows) => queryRows((r ?? []) as readonly Row[], query, fields)
      // Rows in hand answer at once; only a loader that fetches is waited for.
      if (rows instanceof Promise) return rows.then(run)
      return rows == null && typeof source !== 'function' ? undefined : run(rows)
    },
  },
)

const calls = computed(() => (Array.isArray(props.args) ? props.args : [props.args]) as Args[])
const input = computed(() => {
  const args = calls.value.at(-1)
  return typeof args === 'string' ? parsePartial(args) : { value: args, done: args != null }
})
// The screen the earlier calls made, put together once however long this one streams.
const surfaceId = computed(() => (input.value.value as Partial<RenderInput>)?.surfaceId)
const earlier = computed<readonly Args[]>((old) => {
  const now = calls.value.slice(0, -1)
  return old && now.length === old.length && now.every((c, i) => c === old[i]) ? old : now
})
const base = computed(() =>
  screenOf(earlier.value.map(readCall).filter((c) => c && c.surfaceId === surfaceId.value)),
)
watch(
  input,
  ({ value, done }) => {
    if (!value) return
    // Components download while the rest of the screen streams, not one level at a time.
    const parts = (value as Partial<RenderInput>).components
    const { update } = value as Partial<RenderInput>
    const all = [
      ...((update && base.value?.components) || []),
      ...(Array.isArray(parts) ? parts : []),
    ]
    preload(all.map((c) => (c as { component?: string })?.component ?? ''))
    screen.apply(value as Partial<RenderInput>, done, update ? [base.value] : [])
    const surface = screen.surface.value
    if (surface)
      tell({ type: 'call', surface, calls: calls.value, done, check: props.catalog.check })
  },
  { immediate: true },
)
// New rows from your app (a refetch, a store change) show at once. Functions are compared by
// nothing: an inline arrow is new on every render.
let arrays: unknown[] = []
let stops: (() => void)[] = []
watch(
  // Only rows count: a function written inline is a new one on every render.
  () => Object.values(props.data).map((v) => (typeof v === 'function' ? null : v)),
  (now) => {
    if (now.length === arrays.length && now.every((rows, i) => rows === arrays[i])) return
    const first = !arrays.length
    arrays = now
    // Reactive rows edited in place (a store, an Undo) load again too.
    stops.forEach((stop) => stop())
    stops = now
      .filter((rows) => Array.isArray(rows) && isReactive(rows))
      .map((rows) => watch(rows as object, () => screen.refresh(), { deep: true }))
    if (!first) screen.refresh()
  },
  { immediate: true },
)
onScopeDispose(() => {
  stops.forEach((stop) => stop())
  screen.close()
})

defineExpose({
  /** Loads every query again. */
  refresh: () => screen.refresh(),
})
</script>
