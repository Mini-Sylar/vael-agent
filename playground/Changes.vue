<template>
  <main class="canvas">
    <Card v-if="calls.length">
      <AgentScreen :catalog="catalog" :args="calls" :data="{ stays: rows }" @action="save" />
    </Card>
    <AgentDevtools />
  </main>
</template>

<script setup lang="ts">
// AgentScreen the way an app uses it, for scripts/check-changes.mjs: the script writes the calls.
import { shallowRef } from 'vue'
import { Card } from 'vael-ui'
import { AgentScreen, defineCatalog } from '../src/vue/root'
import { AgentDevtools } from '../src/vue/devtools'

const catalog = defineCatalog({
  sources: {
    stays: {
      description: 'One row per stay.',
      fields: { id: 'text', guest: 'text', room: ['Loft', 'Garden'], nights: 'number' },
    },
  },
  actions: { confirmStay: 'Confirms a stay. Values: id.' },
})
const count = Number(new URLSearchParams(location.search).get('n') ?? 12)
const stays = Array.from({ length: count }, (_, i) => ({
  id: `s${i}`,
  guest: ['Alex Morgan', 'Sam Taylor', 'Jo Reed'][i % 3]!,
  room: i % 2 ? 'Loft' : 'Garden',
  nights: 1 + (i % 5),
}))

type Rows = typeof stays | undefined
const rows = shallowRef<Rows | (() => Promise<Rows>)>(stays)
const calls = shallowRef<string[]>([])
const saved: unknown[] = []
const save = (name: string, values: Record<string, unknown>) => {
  saved.push({ name, values })
  if (values.id === 's1') throw new Error('That stay is locked.')
}
Object.assign(window, {
  __calls: (now: string[]) => (calls.value = now),
  /** The app's rows: null while they load, 'failed' for an API that is down until window.__up. */
  __rows: (now: 'all' | 'none' | 'failed' | null) =>
    (rows.value =
      now === 'failed'
        ? () => ('__up' in window ? Promise.resolve(stays) : Promise.reject(new Error('503')))
        : now === 'all'
          ? stays
          : now === 'none'
            ? []
            : undefined),
  __saved: saved,
  __catalog: catalog,
})
</script>
