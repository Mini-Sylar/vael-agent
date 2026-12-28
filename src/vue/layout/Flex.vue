<template>
  <div
    v-hover-indicator="slides && { itemSelector: 'button.a2-item', scope: '.a2-column' }"
    :class="['a2-flex', `a2-${dir}`]"
    :style="{ justifyContent: JUSTIFY[justify ?? ''], alignItems: ALIGN[align ?? ''] }"
  >
    <slot />
  </div>
</template>

<script setup lang="ts">
// A2UI's Row, Column and List: a flex box whose direction the data can turn.
import { computed, inject } from 'vue'
import { vHoverIndicator } from 'vael-ui'
import { ROW_HOVER } from '../../render/keys'

const props = defineProps<{
  base: 'row' | 'column'
  justify?: string
  align?: string
  direction?: string
}>()
// Rows in a column share one highlight, as in vael-ui's own lists.
const slides = props.base === 'column' && !inject(ROW_HOVER, false)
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
