<template>
  <div class="a2-stat">
    <p class="a2-stat-label">{{ label }}</p>
    <div class="a2-stat-line">
      <p class="a2-stat-value">
        <AnimatedNumber v-if="value != null" :value="value" :format="options" /><template v-else
          >—</template
        >
      </p>
      <svg
        v-if="points.length"
        class="a2-stat-trend"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <polygon :points="`0,100 ${points.join(' ')} 100,100`" />
        <polyline :points="points.join(' ')" />
      </svg>
    </div>
    <p v-if="delta != null" :class="['a2-stat-delta', delta >= 0 ? 'is-up' : 'is-down']">
      {{ `${delta >= 0 ? '+' : '−'}${Math.abs(delta * 100).toFixed(1)}%` }}
    </p>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { AnimatedNumber } from 'vael-ui'
import { numberFormat } from '../../render/value'
import { sparkline } from '../../render/views'

const props = defineProps<{
  label?: string
  value?: number
  format?: string
  currency?: string
  delta?: number
  trend?: unknown
  y?: string
}>()
const options = computed<Intl.NumberFormatOptions>(() => ({
  ...numberFormat(props),
  ...(props.format !== 'currency' && { maximumFractionDigits: 1 }),
}))
const points = computed(() => sparkline(props.trend, props.y))
</script>
