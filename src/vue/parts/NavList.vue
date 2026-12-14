<template>
  <nav v-hover-indicator="{ itemSelector: '.a2-nav-item' }" class="a2-nav">
    <Button
      v-for="item in items ?? []"
      :key="item.value"
      variant="ghost"
      :class="['a2-nav-item', item.value === modelValue && 'is-current']"
      :aria-current="item.value === modelValue ? 'page' : undefined"
      @click="pick(item.value)"
    >
      <span class="a2-nav-label">{{ item.label }}</span>
      <span v-if="item.count != null" class="a2-nav-count">{{ item.count }}</span>
    </Button>
  </nav>
</template>

<script setup lang="ts">
import { Button, vHoverIndicator } from 'vael-ui'

defineProps<{ items?: { label: string; value: string; count?: number }[]; modelValue?: unknown }>()
const emit = defineEmits<{ 'update:modelValue': [value: string]; select: [value: string] }>()
const pick = (value: string) => {
  emit('update:modelValue', value)
  emit('select', value)
}
</script>
