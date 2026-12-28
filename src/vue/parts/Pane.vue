<template>
  <div class="a2-pane">
    <div v-if="title || $slots.actions" class="a2-pane-head">
      <h2 class="a2-pane-title">{{ title }}</h2>
      <div v-if="$slots.actions" class="a2-pane-actions"><slot name="actions" /></div>
    </div>
    <!-- Fades at a scrolling edge; one highlight slides between the rows, as in vael-ui's lists. -->
    <div
      v-scroll-mask="'y'"
      v-hover-indicator="{ itemSelector: 'button.a2-item' }"
      class="a2-pane-body"
    >
      <slot />
    </div>
  </div>
</template>

<script setup lang="ts">
import { provide } from 'vue'
import { vHoverIndicator, vScrollMask } from 'vael-ui'
import { ROW_HOVER } from '../../render/keys'

defineProps<{ title?: string }>()
// Lists inside leave the highlight to this pane.
provide(ROW_HOVER, true)
</script>
