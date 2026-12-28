<template>
  <p v-if="missing" class="a2-chart-missing">
    Charts need @tanstack/charts: pnpm add @tanstack/charts
  </p>
  <div v-else ref="box" class="a2-chart" :style="{ minBlockSize: `${tall}px` }">
    <component :is="chart" v-if="chart" :chart="config" :height="tall" :aria-label="label" />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, shallowRef, useTemplateRef } from 'vue'
import type { Component } from 'vue'
import { isCode, words } from '../../render/text'

type Row = Record<string, unknown>
const props = withDefaults(
  defineProps<{
    type?: 'bar' | 'line' | 'area' | 'pie' | 'donut'
    data?: Row[]
    x?: string
    y?: string | string[]
    names?: Record<string, string>
    stacked?: boolean
    horizontal?: boolean
    format?: string
    currency?: string
    referenceLines?: { y?: number; x?: string | number; label?: string; color?: string }[]
    label?: string
    height?: number
  }>(),
  // Left out is not false: then the bars choose.
  { horizontal: undefined },
)

// vael-ui's Chart and TanStack Charts load with the first chart on screen.
const chart = shallowRef<Component>()
const missing = shallowRef(false)
import('vael-ui/chart').then(
  (m) => (chart.value = m.Chart as Component),
  () => (missing.value = true),
)

const numbers = computed(
  () =>
    new Intl.NumberFormat(
      undefined,
      props.format === 'currency'
        ? { style: 'currency', currency: props.currency || 'USD', maximumFractionDigits: 0 }
        : props.format === 'percent'
          ? { style: 'percent', maximumFractionDigits: 1 }
          : { maximumFractionDigits: 1 },
    ),
)
// Grouped by day ("2026-12-07") or month ("2026-12"): a short date on the axis and in the tooltip.
const days = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' })
const months = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  year: '2-digit',
  timeZone: 'UTC',
})
const xText = (v: unknown) => {
  const s = String(v ?? '')
  if (!s) return '—'
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return days.format(new Date(s))
  if (/^\d{4}-\d{2}$/.test(s)) return months.format(new Date(s))
  return isCode(s) ? words(s) : s
}

const box = useTemplateRef<HTMLElement>('box')
const width = shallowRef(0)
let sizes: ResizeObserver | undefined
onMounted(() => {
  if (!box.value) return
  width.value = box.value.clientWidth
  sizes = new ResizeObserver(([entry]) => (width.value = entry!.contentRect.width))
  sizes.observe(box.value)
})
onBeforeUnmount(() => sizes?.disconnect())

// Names that don't fit side by side lose their labels: those bars lie down, each beside its name.
const across = computed(() => {
  if ((props.type ?? 'bar') !== 'bar') return false
  if (props.horizontal != null) return props.horizontal
  const names = (props.data ?? []).map((row) => row[props.x ?? ''])
  if (!width.value || names.some((v) => v != null && typeof v !== 'string')) return false
  // Days and months keep their order from left to right.
  if (names.some((v) => /^\d{4}-\d{2}/.test(String(v)))) return false
  const longest = Math.max(0, ...names.map((v) => xText(v).length))
  return names.length * (longest * 7 + 16) > width.value - 48
})
// Bars side by side each need the height of their number.
const perName = computed(() => (props.stacked || !Array.isArray(props.y) ? 1 : props.y.length))
const tall = computed(() => {
  if (props.height != null) return props.height
  if (!across.value) return 240
  const rows = Math.min(props.data?.length ?? 0, 60)
  return Math.max(160, 40 + rows * Math.max(32, perName.value * 20 + 8))
})

// Beside the bars, a name keeps to under half of the chart.
const nameText = (v: unknown) => {
  const name = xText(v)
  const most = Math.max(10, Math.floor((width.value * 0.42) / 7))
  return across.value && name.length > most ? `${name.slice(0, most - 1).trimEnd()}…` : name
}

const config = computed(() => {
  const keys = props.y == null ? [] : Array.isArray(props.y) ? props.y : [props.y]
  const data = props.data ?? []
  const format = (v: number) => numbers.value.format(v)
  if (props.type === 'pie' || props.type === 'donut')
    return { type: props.type, data, name: props.x, value: keys[0], format }
  return {
    type: props.type ?? 'bar',
    data,
    x: props.x,
    y: keys.map((key) => ({ key, label: props.names?.[key] ?? key })),
    stacked: props.stacked,
    horizontal: across.value,
    labels: across.value,
    format,
    xFormat: nameText,
    referenceLines: props.referenceLines,
  } as never
})
</script>
