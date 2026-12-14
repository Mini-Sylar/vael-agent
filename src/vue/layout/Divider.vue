<template>
  <hr :class="['a2-divider', axis === 'vertical' && 'a2-divider-v']" />
</template>

<script setup lang="ts">
defineProps<{ axis?: string }>()
</script>
