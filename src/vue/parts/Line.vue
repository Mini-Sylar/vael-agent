<template>
  <span :class="['a2-line', dashed && 'is-dashed']" :style="box" />
</template>

<script setup lang="ts">
// A straight connector between two data positions: a dependency, a threshold, a target.
import { computed } from 'vue'
import { toneVar } from '../../render/canvas'
import { useMark } from '../../render/marks'

const props = defineProps<{
  x?: unknown
  y?: unknown
  x2?: unknown
  y2?: unknown
  tone?: string
  dashed?: boolean
}>()
const { scales, index } = useMark('Line', () => ({ x: props.x, x2: props.x2, y: props.y }))
const box = computed(() => {
  const s = scales.value
  const at = (v: unknown) => (s.days || !s.cell ? s.x(v) : s.xc(v))
  const row = (v: unknown) => (s.yLinear ? s.y(v, 0) : s.y(v, index()) + s.rowHeight / 2)
  const x1 = at(props.x)
  const y1 = row(props.y)
  const x2 = at(props.x2)
  const y2 = row(props.y2 ?? props.y)
  return {
    left: `${x1}px`,
    top: `${y1}px`,
    width: `${Math.hypot(x2 - x1, y2 - y1)}px`,
    transform: `rotate(${Math.atan2(y2 - y1, x2 - x1)}rad)`,
    borderColor: props.tone ? toneVar(props.tone) : 'var(--ui-text-muted)',
  }
})
</script>
