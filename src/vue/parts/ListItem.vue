<template>
  <component
    :is="onClick ? 'button' : 'div'"
    :type="onClick ? 'button' : undefined"
    :class="['a2-item', selected && 'is-selected', emphasis && 'is-emphasis']"
    :aria-current="selected ? 'true' : undefined"
    @click="onClick?.()"
  >
    <span v-if="$slots.leading" class="a2-item-leading"><slot name="leading" /></span>
    <span class="a2-item-text">
      <span class="a2-item-title">{{ title }}</span>
      <span v-if="description" class="a2-item-description">{{ description }}</span>
    </span>
    <span v-if="meta" class="a2-item-meta">{{ meta }}</span>
    <span v-if="$slots.trailing" class="a2-item-trailing"><slot name="trailing" /></span>
  </component>
</template>

<script setup lang="ts">
// onClick is a prop: a row with somewhere to go is a button, one without is plain text.
defineProps<{
  title?: string
  description?: string
  meta?: string
  selected?: boolean
  emphasis?: boolean
  onClick?: () => void
}>()
</script>
