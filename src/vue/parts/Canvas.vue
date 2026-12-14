<template>
  <div
    ref="root"
    :class="['a2-canvas', scales.yLinear && 'is-chart', gutter && 'has-gutter']"
    :style="accent && { '--a2-accent': accent }"
  >
    <ul v-if="legend.length > 1" class="a2-canvas-legend">
      <li v-for="s in legend" :key="s.name">
        <span class="a2-canvas-swatch" :style="{ background: s.color }" />{{ s.name }}
      </li>
    </ul>
    <div v-if="gutter" class="a2-canvas-gutter" :style="{ height: `${scales.plotHeight}px` }">
      <template v-if="scales.yLinear">
        <span
          v-for="tick in scales.yTicks"
          :key="String(tick.value)"
          class="a2-canvas-y-tick"
          :style="{ top: `${tick.at}px` }"
          >{{ tick.label }}</span
        >
      </template>
      <template v-else>
        <div
          v-for="(v, i) in scales.yNames"
          :key="String(v)"
          class="a2-canvas-row-label"
          :style="{ height: `${scales.bandHeights[i] ?? rowHeight}px` }"
        >
          {{ String(v) }}
        </div>
      </template>
    </div>
    <div
      :class="['a2-canvas-axis', scales.xTicks.some((t) => t.group) && 'is-grouped']"
      aria-hidden="true"
    >
      <span
        v-for="tick in scales.xTicks"
        :key="String(tick.value)"
        :class="[
          'a2-canvas-tick',
          tick.center && 'is-center',
          tick.group && 'is-group',
          isToday(tick) && 'is-today',
        ]"
        :style="{ left: `${tick.at}px` }"
        >{{ tick.label }}</span
      >
    </div>
    <div ref="plot" class="a2-canvas-plot" :style="{ height: `${scales.plotHeight}px` }">
      <span
        v-for="([left, w], i) in scales.weekends"
        :key="`w${i}`"
        class="a2-canvas-weekend"
        :style="{ left: `${left}px`, width: `${w}px` }"
      />
      <template v-if="scales.yLinear">
        <span
          v-for="tick in scales.yTicks"
          :key="`y${String(tick.value)}`"
          :class="['a2-canvas-hgrid', tick.value === 0 && 'is-base']"
          :style="{ top: `${tick.at}px` }"
        />
      </template>
      <template v-else>
        <span
          v-for="tick in scales.xTicks.filter((t) => t.line != null && !t.group)"
          :key="String(tick.value)"
          class="a2-canvas-grid"
          :style="{ left: `${tick.line}px` }"
        />
      </template>
      <!-- A line between band rows, so a person's lanes read as one group. -->
      <template v-if="yType === 'band' && xType !== 'linear'">
        <span
          v-for="(top, i) in bandRules"
          :key="i"
          class="a2-canvas-band-rule"
          :style="{ top: `${top}px` }"
        />
      </template>
      <!-- Today: its column on a day-by-day axis, a line at now on a finer one. -->
      <span
        v-if="todayAt != null"
        :class="scales.days ? 'a2-canvas-today-cell' : 'a2-canvas-today'"
        :style="
          scales.days
            ? { left: `${scales.x0(todayAt)}px`, width: `${scales.cell}px` }
            : { left: `${scales.x(todayAt)}px` }
        "
      />
      <slot v-if="width" />
    </div>
  </div>
</template>

<script setup lang="ts">
// A drawing surface that owns the scales: marks (Bar, Label, Line, Series) give data values, never
// pixels. A timeline reads its axis on top; a chart (yType linear) reads values on the left, x below.
import { computed, onBeforeUnmount, onMounted, provide, ref, shallowRef, useTemplateRef } from 'vue'
import { makeScales, type Tick } from '../../render/canvas'
import { MARKS, SCALES, type MarkExtent } from '../../render/keys'

const props = withDefaults(
  defineProps<{
    xType?: string
    xDomain?: unknown[]
    yType?: string
    yDomain?: unknown[]
    rowHeight?: number
    height?: number
    xFormat?: string
    today?: boolean
  }>(),
  { xType: 'time', xDomain: () => [], yType: 'row', yDomain: () => [], rowHeight: 36 },
)

const root = useTemplateRef<HTMLElement>('root')
const plot = useTemplateRef<HTMLElement>('plot')
const width = ref(0)
// The brand colour when it has a hue; a grey brand (black buttons) draws marks in blue instead.
const accent = ref<string>()
let observer: ResizeObserver | undefined
onMounted(() => {
  observer = new ResizeObserver(([e]) => (width.value = e!.contentRect.width))
  if (plot.value) observer.observe(plot.value)
  accent.value = brandHasHue(root.value) ? 'var(--ui-primary)' : undefined
})
onBeforeUnmount(() => observer?.disconnect())

function brandHasHue(el: HTMLElement | null) {
  if (!el) return false
  const probe = document.createElement('span')
  probe.style.color = 'var(--ui-primary)'
  el.appendChild(probe)
  const color = getComputedStyle(probe).color
  probe.remove()
  // Any colour syntax to RGB, through a 1 px canvas.
  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  if (!ctx) return false
  ctx.fillStyle = color
  ctx.fillRect(0, 0, 1, 1)
  const [r = 0, g = 0, b = 0] = ctx.getImageData(0, 0, 1, 1).data
  return Math.max(r, g, b) - Math.min(r, g, b) > 48
}

// Marks report their extent here. A screen with hundreds of marks updates them all at once, so the
// Canvas redraws once per tick for the lot, not once per mark.
const marks = new Map<object, MarkExtent>()
const version = shallowRef(0)
let queued = false
const changed = () => {
  if (queued) return
  queued = true
  queueMicrotask(() => {
    queued = false
    version.value++
  })
}
const same = (a: MarkExtent | undefined, b: MarkExtent) =>
  !!a &&
  (Object.keys(b) as (keyof MarkExtent)[]).every((k) =>
    b[k] && typeof b[k] === 'object'
      ? JSON.stringify(a[k]) === JSON.stringify(b[k])
      : a[k] === b[k],
  )
const scales = computed(() => {
  void version.value
  return makeScales(props, width.value, marks)
})
provide(SCALES, scales)
provide(MARKS, {
  set: (m, e) => {
    if (same(marks.get(m), e)) return
    marks.set(m, e)
    changed()
  },
  delete: (m) => void (marks.delete(m) && changed()),
  series: (m) => {
    void version.value
    const list = [...marks].filter(([, e]) => e.series).map(([k]) => k)
    const i = list.indexOf(m)
    return {
      index: i < 0 ? list.length : i,
      count: Math.max(list.length, i < 0 ? list.length + 1 : 0),
    }
  },
})

// Row names on a band axis, values on a linear one.
const gutter = computed(() => props.yType === 'band' || props.yType === 'linear')
const bandRules = computed(() =>
  scales.value.bandHeights
    .slice(0, -1)
    .map((_, i) => scales.value.bandHeights.slice(0, i + 1).reduce((a, n) => a + n, 0)),
)
// Two series or more get a legend; one is named by the card's title.
const legend = computed(() => {
  void version.value
  const seen = new Map<string, string>()
  for (const e of marks.values()) if (e.series) seen.set(e.series.name, e.series.color)
  return [...seen].map(([name, color]) => ({ name, color }))
})
const todayAt = computed(() => {
  const s = scales.value
  if (!props.today || props.xType !== 'time' || !s.width) return null
  const now = Date.now()
  const at = s.x(now)
  return at >= 0 && at <= s.width ? now : null
})
const isToday = (tick: Tick) =>
  scales.value.days &&
  !!tick.center &&
  typeof tick.value === 'number' &&
  Math.floor(tick.value / 864e5) === Math.floor(Date.now() / 864e5)
</script>
