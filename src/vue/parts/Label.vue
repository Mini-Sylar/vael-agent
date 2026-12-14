<template>
  <span class="a2-label" :style="box">{{ text }}</span>
</template>

<script setup lang="ts">
// Text at a data position: centred on a band or a day, starting at a point on a continuous axis.
import { computed } from 'vue'
import { toneVar } from '../../render/canvas'
import { useMark } from '../../render/marks'

const props = defineProps<{ x?: unknown; y?: unknown; text?: string; tone?: string }>()
const { scales, index } = useMark('Label', () => ({ x: props.x, y: props.y }))
const box = computed(() => {
  const s = scales.value
  const centred = !!s.cell
  return {
    left: `${s.xc(props.x)}px`,
    top: `${s.yLinear ? s.y(props.y, 0) : s.y(props.y, index()) + s.rowHeight / 2}px`,
    color: props.tone ? toneVar(props.tone) : undefined,
    transform: centred ? 'translate(-50%, -50%)' : 'translateY(-50%)',
  }
})
</script>
