<template>
  <div
    :class="['a2-flex', `a2-${dir}`]"
    :style="{ justifyContent: JUSTIFY[justify ?? ''], alignItems: ALIGN[align ?? ''] }"
  >
    <slot />
  </div>
</template>

<script setup lang="ts">
// A2UI's Row, Column and List: a flex box whose direction the data can turn.
import { computed } from 'vue'

const props = defineProps<{
  base: 'row' | 'column'
  justify?: string
  align?: string
  direction?: string
}>()
const JUSTIFY: Record<string, string> = {
  start: 'flex-start',
  center: 'center',
  end: 'flex-end',
  spaceBetween: 'space-between',
  spaceAround: 'space-around',
  spaceEvenly: 'space-evenly',
  stretch: 'stretch',
}
const ALIGN: Record<string, string> = {
  start: 'flex-start',
  center: 'center',
  end: 'flex-end',
  stretch: 'stretch',
}
const dir = computed(() =>
  props.direction === 'horizontal' ? 'row' : props.direction === 'vertical' ? 'column' : props.base,
)
</script>
