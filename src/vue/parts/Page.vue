<template>
  <section :class="['a2-page', width && width !== 'full' && `a2-page-${width}`]">
    <header class="a2-page-header">
      <div class="a2-page-heading">
        <h1 class="a2-page-title">{{ title }}</h1>
        <p v-if="description" class="a2-page-description">{{ description }}</p>
      </div>
      <div v-if="$slots.actions" class="a2-page-actions"><slot name="actions" /></div>
    </header>
    <div class="a2-page-body"><slot /></div>
  </section>
</template>

<script setup lang="ts">
defineProps<{ title?: string; description?: string; width?: 'full' | 'medium' | 'narrow' }>()
</script>
