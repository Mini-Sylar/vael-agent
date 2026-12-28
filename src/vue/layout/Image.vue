<template>
  <img
    :src="url"
    :class="['a2-image', variant && `a2-image-${variant}`]"
    :style="{ objectFit: fit as any }"
    :alt="description ?? ''"
  />
</template>

<script setup lang="ts">
defineProps<{ url?: string; description?: string; fit?: string; variant?: string }>()
</script>
