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
import type { CatalogSource, Catalog } from '../defineCatalog'
import { createScreen } from '../render/session'
import { preload } from '../render/catalog'
import { parsePartial } from '../render/partial'
import { queryRows, type Row } from '../data'
import type { RenderInput } from '../ids'
import A2uiNode from './A2uiNode.vue'

// Any row shape: your own interfaces, not just plain records.
type Rows = readonly object[] | null | undefined
type Load = Rows | ((query: { where: Record<string, unknown> }) => Rows | Promise<Rows>)

const props = defineProps<{
  /** From defineCatalog. */
  catalog: Catalog<S, A>
  /** The tool call's arguments: the JSON text as it streams in, or the parsed object. */
  args: string | object | null | undefined
  /** Each source's rows: an array, or a function that loads them with your API client. */
  data: { [K in keyof S]: Load }
  /** Your Vue components, under the names given to defineCatalog. */
  components?: Record<string, Component>
  /** Runs an action from the screen. The screen's data loads again once it resolves. */
  onAction?: (name: Extract<keyof A, string>, values: Record<string, any>) => unknown
}>()

const screen = createScreen(
  async ({ name, context }) => {
    await props.onAction?.(name as Extract<keyof A, string>, context)
    screen.refresh()
  },
  {
    components: props.components,
    load(query) {
      const source = props.data[query.source as keyof S] as Load
      const rows = typeof source === 'function' ? source({ where: query.where ?? {} }) : source
      const run = (r: Rows) => queryRows((r ?? []) as readonly Row[], query)
      // Rows in hand answer at once; only a loader that fetches is waited for.
      return rows instanceof Promise ? rows.then(run) : run(rows)
    },
  },
)

const input = computed(() =>
  typeof props.args === 'string'
    ? parsePartial(props.args)
    : { value: props.args, done: props.args != null },
)
watch(
  input,
  ({ value, done }) => {
    if (!value) return
    // Components download while the rest of the screen streams, not one level at a time.
    const parts = (value as Partial<RenderInput>).components
    if (Array.isArray(parts))
      preload(parts.map((c) => (c as { component?: string })?.component ?? ''))
    screen.apply(value as Partial<RenderInput>, done)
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
onScopeDispose(() => stops.forEach((stop) => stop()))

defineExpose({
  /** Loads every query again. */
  refresh: () => screen.refresh(),
})
</script>
