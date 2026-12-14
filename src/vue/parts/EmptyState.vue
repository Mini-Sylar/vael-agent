<template>
  <div class="a2-empty">
    <p class="a2-empty-title">{{ title }}</p>
    <p v-if="description" class="a2-empty-description">{{ description }}</p>
    <div v-if="$slots.default" class="a2-empty-actions"><slot /></div>
  </div>
</template>

<script setup lang="ts">
defineProps<{ title?: string; description?: string }>()
</script>
