<template>
  <component :is="Tag" v-if="shown.kind === 'tag'" size="sm" :variant="shown.tone">{{
    shown.text
  }}</component>
  <span v-else-if="format === 'person' && shown.kind === 'text'" class="a2-cell a2-person">
    <component :is="Avatar" :name="shown.text" size="sm" aria-hidden="true" />{{ shown.text }}
  </span>
  <span v-else :class="['a2-cell', `is-${shown.kind}`]">{{ shown.text }}</span>
</template>

<script setup lang="ts">
// A value with no template of its own: dates read as dates, codes ("in_progress") as a Tag,
// numbers line up, an empty value is a dash. So a screen looks right even when the model wrote none.
import { computed } from 'vue'
import { registry } from '../../render/catalog'
import { read } from '../../render/value'

// vael-ui's own, loaded on first use like every catalog component.
const { Tag, Avatar } = registry.components
const props = defineProps<{
  value?: unknown
  /** Decimals every number in this column shows. */
  digits?: number
  format?: string
  currency?: string
}>()
const shown = computed(() => read(props.value, props))
</script>
