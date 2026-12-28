<template>
  <Drawer
    v-model:open="open"
    :modal="false"
    size="lg"
    title="Agent screens"
    :ui="{ body: 'a2-dev-body' }"
  >
    <p v-if="!screen" class="a2-dev-note">
      No screen is on the page. Ask your assistant for one, and it shows up here.
    </p>
    <template v-else>
      <Select
        v-if="screens.length > 1"
        :model-value="screen.key"
        :items="picks"
        aria-label="Screen"
        size="sm"
        @update:model-value="(key) => (picked = key as number)"
      />
      <Tabs
        ref="tabs"
        v-model:active="tab"
        :items="TABS"
        id-base="a2-dev"
        indicator="underline"
        aria-label="About this screen"
      >
        <template #tab="{ item }">
          {{ item }}
          <span v-if="counts[item]" class="a2-dev-count">{{ counts[item] }}</span>
        </template>
      </Tabs>
      <div class="a2-dev-panel" v-bind="tabs?.panelProps(tab)">
        <template v-if="tab === 'Parts'">
          <Tree
            :key="screen.key"
            v-model="part"
            v-model:expanded="openParts"
            :items="parts"
            :filterable="false"
            show-lines="guides"
          >
            <template #label="{ node }">
              {{ node.label }} <span class="a2-dev-dim">{{ node.text }}</span>
            </template>
          </Tree>
          <pre v-if="partJson" class="a2-dev-code" tabindex="0">{{ partJson }}</pre>
          <p v-else class="a2-dev-note">Pick a part to see its props.</p>
        </template>
        <Tree
          v-else-if="tab === 'Data'"
          :key="`data-${screen.key}`"
          :items="data"
          :filterable="false"
          selection-mode="none"
          expand-on-row-click
          show-lines="guides"
          empty-text="This screen holds no data yet."
        >
          <template #label="{ node }">
            {{ node.label }} <span class="a2-dev-dim">{{ node.text }}</span>
          </template>
        </Tree>
        <template v-else-if="tab === 'Queries'">
          <p v-if="!screen.queries.length" class="a2-dev-note">This screen asks for no data.</p>
          <section v-for="q in screen.queries" :key="q.query.path" class="a2-dev-entry">
            <header>
              <strong>{{ q.query.path }}</strong>
              <span class="a2-dev-dim">{{ q.query.source }}</span>
              <Tag v-if="q.error" variant="danger" size="sm">Failed</Tag>
              <span class="a2-dev-end">
                {{ q.rows == null ? '' : `${q.rows} ${q.rows === 1 ? 'row' : 'rows'}, `
                }}{{ q.ms }} ms
              </span>
            </header>
            <p v-if="q.error" class="a2-dev-error">{{ q.error }}</p>
            <pre class="a2-dev-code" tabindex="0">{{ json(asked(q.query)) }}</pre>
          </section>
        </template>
        <template v-else-if="tab === 'Actions'">
          <p v-if="!screen.actions.length" class="a2-dev-note">
            Nothing has run yet. Actions are listed as people use the screen.
          </p>
          <section v-for="a in screen.actions" :key="a.key" class="a2-dev-entry">
            <header>
              <strong>{{ a.name }}</strong>
              <Tag v-if="a.error" variant="danger" size="sm">Failed</Tag>
              <span class="a2-dev-end">{{ a.ms }} ms</span>
            </header>
            <p v-if="a.error" class="a2-dev-error">{{ a.error }}</p>
            <pre class="a2-dev-code" tabindex="0">{{ json(a.values) }}</pre>
          </section>
        </template>
        <template v-else-if="tab === 'Check'">
          <p v-if="!screen.done" class="a2-dev-note">The screen is still arriving.</p>
          <p v-else-if="!problems.length" class="a2-dev-note">
            This screen passes the check, and every part of it was drawn.
          </p>
          <ul v-else class="a2-dev-problems">
            <li v-for="p in problems" :key="p">{{ p }}</li>
          </ul>
        </template>
        <template v-else>
          <section v-for="(c, i) in callTexts" :key="i" class="a2-dev-entry">
            <header>
              <strong>{{ c.update ? 'Change' : 'Whole screen' }}</strong>
              <span class="a2-dev-end">{{ c.size }}</span>
            </header>
            <pre class="a2-dev-code" tabindex="0">{{ c.text }}</pre>
          </section>
        </template>
      </div>
    </template>
  </Drawer>
  <Button
    v-if="screens.length"
    v-show="!open"
    ref="opener"
    class="a2-dev-open"
    icon
    variant="outline"
    title="Agent screens"
    :aria-label="problems.length ? `Agent screens, problems: ${problems.length}` : 'Agent screens'"
    @click="open = true"
  >
    <svg viewBox="3.6 0.1 28 28" class="a2-dev-logo" aria-hidden="true">
      <path :d="LOGO" fill="currentColor" />
    </svg>
    <span v-if="problems.length" class="a2-dev-badge" aria-hidden="true">{{
      problems.length
    }}</span>
  </Button>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, shallowRef, useTemplateRef, watch } from 'vue'
import { Button, Drawer, Select, Tabs, Tag, Tree, useDrag } from 'vael-ui'
import { readCall } from '../../changes'
import { LOGO } from '../../render/logo'
import type { Query } from '../../ids'
import { parsePartial } from '../../render/partial'
import { componentTree, dataTree, screens, type DevNode } from '../../render/devtools-store'

const TABS = ['Parts', 'Data', 'Queries', 'Actions', 'Check', 'Calls']
const open = shallowRef(false)
const tab = shallowRef('Parts')
const tabs = useTemplateRef('tabs')

// Wherever it starts, it covers something in some app: drag it off, and it stays there.
const PLACE = 'vael-agent-devtools-spot'
const opener = useTemplateRef('opener')
const openerEl = computed(() => opener.value?.el ?? null)
const drag = useDrag({
  el: openerEl,
  bounds: () => {
    const el = openerEl.value
    if (!el) return {}
    const { offsetLeft: x, offsetTop: y, offsetWidth: w, offsetHeight: h } = el
    return { x: [8 - x, innerWidth - x - w - 8], y: [8 - y, innerHeight - y - h - 8] }
  },
  onRelease: ({ projected }) => projected,
  onRest: (at) => {
    try {
      localStorage.setItem(PLACE, JSON.stringify(at))
    } catch {} // Storage can be turned off.
  },
})
watch(
  openerEl,
  (el) => {
    if (!el) return
    try {
      const at = JSON.parse(localStorage.getItem(PLACE) ?? 'null')
      if (Number.isFinite(at?.x) && Number.isFinite(at?.y)) drag.throwTo(at)
    } catch {}
  },
  // After useDrag's own, which starts each new element at home.
  { flush: 'post' },
)

// A smaller window never leaves it out of sight.
const stay = () => drag.throwTo({ x: drag.x.value, y: drag.y.value })
onMounted(() => window.addEventListener('resize', stay))
onBeforeUnmount(() => window.removeEventListener('resize', stay))

// The newest screen, until one is picked.
const picked = shallowRef<number | null>(null)
const screen = computed(
  () => screens.value.find((s) => s.key === picked.value) ?? screens.value[0] ?? null,
)
const picks = computed(() => screens.value.map((s) => ({ value: s.key, label: s.surface.id })))

const json = (v: unknown) => JSON.stringify(v, null, 2)
const asked = ({ path: _, source: __, ...rest }: Query) => rest

const parts = computed(() => (screen.value ? componentTree(screen.value.surface) : []))
const part = shallowRef<string | null>(null)
const openParts = shallowRef<(string | number)[]>([])
const folders = (nodes: DevNode[]): string[] =>
  nodes.flatMap((n) => (n.children ? [n.value, ...folders(n.children)] : []))
watch(
  parts,
  (now) => {
    openParts.value = folders(now)
  },
  { immediate: true },
)
const partJson = computed(() => {
  const c = screen.value?.surface.component(part.value?.split('/').at(-1) ?? '').value
  return c && json({ id: c.id, component: c.type, ...c.props })
})
const data = computed(() => dataTree(screen.value?.surface.data.read('/')))

// What the check says about the screen shown, with the parts that broke while drawing.
const errors = shallowRef<string[]>([])
watch(
  () => [screen.value, screen.value?.calls, screen.value?.done] as const,
  async ([now, calls, done], _, onCleanup) => {
    let stale = false
    onCleanup(() => (stale = true))
    errors.value = []
    if (!now?.check || !calls?.length || !done) return
    const result = (await now.check(calls.at(-1), { previous: calls.slice(0, -1) })) as {
      errors?: string[]
    }
    if (!stale) errors.value = result.errors ?? []
  },
  { immediate: true },
)
const problems = computed(() => [
  ...errors.value,
  ...(screen.value?.failures.map((f) => `"${f.id}" broke while drawing: ${f.message}`) ?? []),
])
const counts = computed<Record<string, number | undefined>>(() => ({
  Check: problems.value.length,
  Queries: screen.value?.queries.filter((q) => q.error).length,
  Actions: screen.value?.actions.filter((a) => a.error).length,
}))

const callTexts = computed(() =>
  (screen.value?.calls ?? [])
    .map((raw) => {
      const call = readCall(raw) ?? (typeof raw === 'string' ? parsePartial(raw).value : null)
      const text = typeof raw === 'string' ? raw : (JSON.stringify(raw) ?? '')
      return {
        update: (call as { update?: boolean } | null)?.update,
        text: call ? json(call) : text,
        size: `${text.length.toLocaleString('en')} characters`,
      }
    })
    .reverse(),
)
</script>
