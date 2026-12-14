<template>
  <slot v-if="has(when)" />
  <slot v-else name="otherwise" />
</template>

<script setup lang="ts">
defineProps<{ when?: unknown }>()
const has = (v: unknown) =>
  !(v == null || v === false || v === 0 || v === '' || (Array.isArray(v) && !v.length))
</script>
