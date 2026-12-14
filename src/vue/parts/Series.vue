<template>
  <svg
    v-if="points.length"
    class="a2-series"
    :width="scales.width"
    :height="scales.plotHeight"
    aria-hidden="true"
  >
    <path v-if="area" class="a2-series-area" :d="areaPath" :style="{ fill: color }" />
    <path class="a2-series-line" :d="linePath" :style="{ stroke: color }" />
    <circle
      v-for="p in shown"
      :key="p.i"
      class="a2-series-dot"
      :cx="p.px"
      :cy="p.py"
      r="4"
      :style="{ fill: color }"
    />
  </svg>
  <!-- Hit columns wider than the line: hover anywhere above a point shows its value. -->
  <span
    v-for="p in points"
    :key="p.i"
    v-tooltip="{ content: p.tip }"
    class="a2-series-hit"
    :style="{ left: `${p.hitLeft}px`, width: `${p.hitWidth}px`, height: `${scales.plotHeight}px` }"
    @pointerenter="hover = p.i"
    @pointerleave="hover = null"
  />
</template>

<script setup lang="ts">
// A line (or area) through a whole list: one mark per series, not per item. x and y name the fields.
import { computed, inject, ref } from 'vue'
import { vTooltip } from 'vael-ui'
import { toNumber } from '../../parts/functions'
import { toneVar } from '../../render/canvas'
import { MARKS } from '../../render/keys'
import { useMark } from '../../render/marks'

const props = defineProps<{
  data?: unknown
  x?: string
  y?: string
  text?: string
  tone?: string
  area?: boolean
}>()

const rows = computed(() =>
  Array.isArray(props.data) ? (props.data as Record<string, unknown>[]).filter(Boolean) : [],
)
const marks = inject(MARKS, null)
// Set once useMark has made the mark; until then the Canvas counts this series as the next one.
let me: object = {}
const slot = () => marks?.series(me) ?? { index: 0, count: 1 }
// One series takes the accent; several take the categorical colours in order, never by rank.
const color = computed(() =>
  props.tone
    ? toneVar(props.tone)
    : slot().count > 1
      ? `var(--a2-series${(slot().index % 8) + 1})`
      : 'var(--a2-accent)',
)
const { scales, self } = useMark('Series', () => ({
  x: undefined,
  y: undefined,
  xs: rows.value.map((r) => r[props.x ?? '']),
  ys: rows.value.map((r) => r[props.y ?? '']),
  series: props.text ? { name: props.text, color: color.value } : undefined,
}))
me = self

const hover = ref<number | null>(null)
const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 })
const dateLabel = (v: unknown) => {
  const s = String(v ?? '')
  if (!/^\d{4}-\d{2}/.test(s)) return s
  const ms = Date.parse(`${s.slice(0, 10).padEnd(10, '-01')}T00:00Z`)
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    ...(s.length > 7 ? { day: 'numeric' } : { year: 'numeric' }),
    timeZone: 'UTC',
  }).format(ms)
}

const points = computed(() => {
  const s = scales.value
  const at = (v: unknown) => (s.cell ? s.xc(v) : s.x(v))
  const list = rows.value
    .map((r, i) => {
      const yv = toNumber(r[props.y ?? ''])
      return { i, px: at(r[props.x ?? '']), py: s.y(yv, 0), ok: Number.isFinite(yv), r, yv }
    })
    .filter((p) => Number.isFinite(p.px))
    .sort((a, b) => a.px - b.px)
  return list.map((p, k) => {
    const prev = list[k - 1]?.px ?? p.px - (s.cell || 24)
    const next = list[k + 1]?.px ?? p.px + (s.cell || 24)
    const hitLeft = Math.max(0, (prev + p.px) / 2)
    return {
      ...p,
      hitLeft,
      hitWidth: Math.min(s.width, (p.px + next) / 2) - hitLeft,
      tip: `${dateLabel(p.r[props.x ?? ''])} · ${props.text ? `${props.text}: ` : ''}${p.ok ? number.format(p.yv) : '–'}`,
    }
  })
})
// Gaps where a value is missing: the line breaks instead of dropping to 0.
const segments = computed(() => {
  const out: (typeof points.value)[] = [[]]
  for (const p of points.value) {
    if (p.ok) out[out.length - 1]!.push(p)
    else if (out[out.length - 1]!.length) out.push([])
  }
  return out.filter((seg) => seg.length)
})
const linePath = computed(() =>
  segments.value
    .map((seg) => seg.map((p, k) => `${k ? 'L' : 'M'}${p.px},${p.py}`).join(''))
    .join(''),
)
const areaPath = computed(() => {
  const base = scales.value.y(0, 0)
  return segments.value
    .map(
      (seg) =>
        `M${seg[0]!.px},${base}${seg.map((p) => `L${p.px},${p.py}`).join('')}L${seg[seg.length - 1]!.px},${base}Z`,
    )
    .join('')
})
// The end point always; the hovered one while the pointer is over it.
const shown = computed(() => {
  const ok = points.value.filter((p) => p.ok)
  const last = ok[ok.length - 1]
  const hovered = ok.find((p) => p.i === hover.value)
  return [last, hovered].filter((p, k, a) => p && a.indexOf(p) === k) as typeof ok
})
</script>
