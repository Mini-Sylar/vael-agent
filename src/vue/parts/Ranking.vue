<template>
  <NoResults v-if="!ranked.rows.length" :data="items" />
  <div v-else class="a2-ranking" :style="{ '--a2-value': `${figure}ch` }">
    <ul v-if="ranked.parts.length > 1" class="a2-activity-kinds">
      <li v-for="p in ranked.parts" :key="p.key" :style="{ '--a2-part': colours.get(p.key) }">
        <span class="a2-activity-count">{{ write(p.value) }}</span> {{ p.label }}
      </li>
    </ul>
    <ol v-hover-indicator="{ itemSelector: 'button.a2-rank' }" class="a2-ranking-rows">
      <li v-for="r in shown" :key="r.key">
        <component
          :is="onSelect ? 'button' : 'div'"
          :type="onSelect ? 'button' : undefined"
          :class="['a2-rank', !r.title && 'is-none']"
          @click="onSelect?.(r.item)"
        >
          <template v-if="people">
            <component
              :is="Avatar"
              v-if="r.title"
              class="a2-rank-face"
              :name="r.title"
              size="sm"
              aria-hidden="true"
            />
            <span v-else class="a2-rank-face is-none" />
          </template>
          <span class="a2-rank-name">{{ r.title || none || '—' }}</span>
          <span class="a2-rank-value">{{ write(r.value) }}</span>
          <span class="a2-rank-bar" aria-hidden="true">
            <template v-if="ranked.parts.length > 1">
              <span
                v-for="p in r.parts"
                :key="p.key"
                :style="{ inlineSize: width(p.value), '--a2-part': colours.get(p.key) }"
              />
            </template>
            <span v-else :style="{ inlineSize: width(r.value) }" />
          </span>
          <span v-if="ranked.parts.length > 1" class="a2-rank-parts">{{
            r.parts.map((p) => `${write(p.value)} ${p.label}`).join(' · ')
          }}</span>
        </component>
      </li>
    </ol>
    <Button
      v-if="shown.length < ranked.rows.length"
      class="a2-ranking-more"
      variant="outline"
      size="sm"
      @click="all = true"
      >+{{ ranked.rows.length - shown.length }}</Button
    >
  </div>
</template>

<script setup lang="ts">
// Who or what has the most. The exact figure is on every row, so there is no axis to read, and
// the bars say what each total is made of. Rows that belong to nobody are named and come last.
import { computed, shallowRef } from 'vue'
import { Button, vHoverIndicator } from 'vael-ui'
import { registry } from '../../render/catalog'
import { read } from '../../render/value'
import { isPerson, itemsOf, rankingOf } from '../../render/views'
import NoResults from './NoResults.vue'

/** Rows shown before the rest wait behind a button. */
const TOP = 8
const { Avatar } = registry.components
const props = defineProps<{
  items?: unknown
  title?: string
  value?: string
  split?: string
  none?: string
  format?: string
  currency?: string
  onSelect?: (item: unknown) => void
}>()
const ranked = computed(() => rankingOf(itemsOf(props.items), props))
const all = shallowRef(false)
const shown = computed(() => {
  const { rows } = ranked.value
  return all.value || rows.length <= TOP + 2 ? rows : rows.filter((r, i) => i < TOP || !r.title)
})
const people = computed(() => isPerson(props.title))
// What needs a hand (or is done) keeps its tone; the rest is ink, a step lighter each, so one thing stands out.
const colours = computed(
  () =>
    new Map(
      ranked.value.parts.map((p, i) => [
        p.key,
        p.tone === 'muted' || p.tone === 'info'
          ? `color-mix(in oklab, var(--ui-text) ${Math.max(14, 50 - i * 18)}%, transparent)`
          : `var(--ui-${p.tone}, var(--ui-primary))`,
      ]),
    ),
)
const write = (v: number) => read(v, { format: props.format, currency: props.currency }).text
// One width for every figure: bars only compare on tracks of one length.
const figure = computed(() => Math.max(...ranked.value.rows.map((r) => write(r.value).length)) + 1)
const width = (v: number) => `${(Math.abs(v) / ranked.value.peak) * 100}%`
</script>
