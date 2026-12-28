<template>
  <Skeleton v-if="data == null" class="a2-pending" />
  <p v-else class="a2-none"><NoRows /></p>
</template>

<script setup lang="ts">
// A view with nothing to show: its rows are still on their way, or there are none.
import { Skeleton } from 'vael-ui'
import NoRows from './NoRows.vue'

defineProps<{ data?: unknown }>()
</script>
