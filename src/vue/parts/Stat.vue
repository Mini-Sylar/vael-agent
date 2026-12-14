<template>
  <div class="a2-stat">
    <p class="a2-stat-label">{{ label }}</p>
    <p class="a2-stat-value"><AnimatedNumber :value="value ?? 0" :format="options" /></p>
    <p v-if="delta != null" :class="['a2-stat-delta', delta >= 0 ? 'is-up' : 'is-down']">
      {{ `${delta >= 0 ? '+' : '−'}${Math.abs(delta * 100).toFixed(1)}%` }}
    </p>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { AnimatedNumber } from 'vael-ui'

const props = defineProps<{
  label?: string
  value?: number
  format?: string
  currency?: string
  delta?: number
}>()
const options = computed<Intl.NumberFormatOptions>(() =>
  props.format === 'currency'
    ? { style: 'currency', currency: props.currency || 'USD', maximumFractionDigits: 0 }
    : props.format === 'percent'
      ? { style: 'percent', maximumFractionDigits: 1 }
      : { maximumFractionDigits: 1 },
)
</script>
