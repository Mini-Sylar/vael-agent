<template>
  <p v-if="missing" class="a2-chart-missing">
    Charts need @tanstack/charts: pnpm add @tanstack/charts
  </p>
  <component
    :is="chart"
    v-else-if="chart"
    :chart="config"
    :height="height ?? 240"
    :aria-label="label"
  />
  <div v-else :style="{ blockSize: `${height ?? 240}px` }" />
</template>

<script setup lang="ts">
import { computed, shallowRef } from 'vue'
import type { Component } from 'vue'

type Row = Record<string, unknown>
const props = defineProps<{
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
}>()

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
// Grouped by day ("2026-12-07"): a short date on the axis and in the tooltip.
const days = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' })
const xText = (v: unknown) =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
    ? days.format(new Date(`${v}T00:00:00Z`))
    : String(v ?? '')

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
    horizontal: props.horizontal,
    format,
    xFormat: xText,
    referenceLines: props.referenceLines,
  } as never
})
</script>

