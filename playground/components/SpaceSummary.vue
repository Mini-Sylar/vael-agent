<template>
  <div class="summary">
    <p class="summary-title">{{ space }}</p>
    <p class="summary-counts">
      <span>{{ counts.requested }} requested</span>
      <span>{{ counts.upcoming }} upcoming</span>
      <span>{{ counts.done }} done</span>
    </p>
  </div>
</template>

<script setup lang="ts">
// Stands in for one of an app's own components: it loads its own data from the app's API.
import { reactive, watchEffect } from 'vue'

const props = defineProps<{ space?: string }>()
const counts = reactive({ requested: 0, upcoming: 0, done: 0 })
watchEffect(async () => {
  const res = await fetch('/api/data', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      path: '/x',
      source: 'bookings',
      where: { space: props.space },
      limit: 500,
    }),
  })
  const rows: { status: string; start?: string }[] = (await res.json()).result ?? []
  const today = new Date().toISOString().slice(0, 10)
  counts.done = rows.filter((r) => r.status === 'done').length
  counts.requested = rows.filter((r) => r.status === 'requested').length
  counts.upcoming = rows.filter((r) => r.status !== 'done' && r.start && r.start >= today).length
})
</script>

<style scoped>
.summary {
  display: grid;
  gap: 4px;
}
.summary-title {
  font-weight: 600;
}
.summary-counts {
  display: flex;
  gap: 12px;
  color: var(--ui-text-muted);
  font-variant-numeric: tabular-nums;
}
</style>
