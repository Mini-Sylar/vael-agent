<template>
  <NoResults :data="items" v-if="!shown.days.length" />
  <div v-else class="a2-activity">
    <div v-if="shown.kinds.length > 1 || shown.pulse.length" class="a2-activity-head">
      <ul class="a2-activity-kinds">
        <li v-for="k in shown.kinds" :key="k.label" :data-tone="k.tone">
          <span class="a2-activity-count">{{ k.count.toLocaleString() }}</span> {{ k.label }}
        </li>
      </ul>
      <div v-if="shown.pulse.length" class="a2-pulse" aria-hidden="true">
        <span v-for="b in shown.pulse" :key="b.key" class="a2-pulse-bar">
          <template v-for="(n, i) in b.counts" :key="i">
            <span
              v-if="n"
              :data-tone="shown.kinds[i]?.tone"
              :style="{ blockSize: `${(n / shown.peak) * 100}%` }"
            />
          </template>
        </span>
      </div>
    </div>

    <section
      v-for="d in all ? shown.days : shown.days.slice(0, RECENT)"
      :key="d.key"
      class="a2-activity-day"
    >
      <h3 class="a2-activity-date">
        <time :datetime="isoDay(d.day)">{{ dayName(d.day) }}</time>
      </h3>
      <ol v-hover-indicator="{ itemSelector: 'button.a2-happening' }" class="a2-activity-runs">
        <li v-for="r in d.runs" :key="r.key" class="a2-run" :data-tone="r.tone">
          <span class="a2-run-node">
            <component :is="Avatar" v-if="r.person" :name="r.person" size="sm" aria-hidden="true" />
            <span class="a2-run-dot" />
          </span>
          <div :class="['a2-run-body', r.list.length === 1 && 'is-one']">
            <p class="a2-run-line">
              <strong v-if="r.person">{{ r.person }}</strong> {{ r.label }}
              <span v-if="r.list.length > 1" class="a2-run-count">{{ r.list.length }}</span>
            </p>
            <component
              :is="onSelect ? 'button' : 'p'"
              v-for="h in open.has(r.key) ? r.list : r.list.slice(0, FOLD)"
              :key="h.key"
              :type="onSelect ? 'button' : undefined"
              class="a2-happening"
              @click="onSelect?.(h.item)"
            >
              <span class="a2-happening-title">{{ h.title }}</span>
              <span v-if="h.before != null || h.after != null" class="a2-happening-change">
                <CellValue :value="h.before" /><span aria-hidden="true">→</span
                ><CellValue :value="h.after" />
              </span>
              <time v-if="h.time" class="a2-happening-time" :datetime="h.at">{{ h.time }}</time>
            </component>
            <Button
              v-if="r.list.length > FOLD && !open.has(r.key)"
              class="a2-run-more"
              variant="ghost"
              size="sm"
              :aria-label="`+${r.list.length - FOLD} ${r.label}`"
              @click="open = new Set(open).add(r.key)"
              >+{{ r.list.length - FOLD }}</Button
            >
          </div>
        </li>
      </ol>
    </section>
    <Button
      v-if="!all && shown.days.length > RECENT"
      class="a2-activity-more"
      variant="outline"
      size="sm"
      @click="all = true"
      >+{{ daysText(shown.days.length - RECENT) }}</Button
    >
  </div>
</template>

<script setup lang="ts">
// What happened, newest first. A run of the same thing by the same person is one line with its
// items under it, and the bars at the top show when the busy days were.
import { computed, shallowRef } from 'vue'
import { Button, vHoverIndicator } from 'vael-ui'
import { registry } from '../../render/catalog'
import { away, daysText, isoDay, shortDay, today } from '../../render/value'
import { activityOf, itemsOf } from '../../render/views'
import CellValue from './CellValue.vue'
import NoResults from './NoResults.vue'

/** Items a run shows before the rest wait behind a button. */
const FOLD = 3
/** Days shown before the older ones wait behind a button. */
const RECENT = 7
const { Avatar } = registry.components
const props = defineProps<{
  items?: unknown
  events?: unknown
  date?: string
  kind?: string
  title?: string
  person?: string
  before?: string
  after?: string
  onSelect?: (item: unknown) => void
}>()
const shown = computed(() => activityOf(itemsOf(props.items), props, props.events))
const open = shallowRef(new Set<string>())
const all = shallowRef(false)
const dayName = (day: number) => (day - today() > -2 ? away(day - today()) : shortDay(day))
</script>
