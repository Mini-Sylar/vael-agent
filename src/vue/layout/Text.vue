<template>
  <component :is="shown.tag" :class="['a2-text', `a2-text-${shown.style}`]">{{
    shown.text
  }}</component>
</template>

<script setup lang="ts">
// A2UI 1.0 Text: variant body or caption; a heading is Markdown, "## Title" (# to #####).
import { computed } from 'vue'

const props = defineProps<{ text?: string | number; variant?: string }>()
const shown = computed(() => {
  const text = String(props.text ?? '')
  const marks = /^(#{1,5})\s+/.exec(text)
  if (marks) {
    const level = `h${marks[1]!.length}`
    return { tag: level, style: level, text: text.slice(marks[0].length) }
  }
  return props.variant === 'caption'
    ? { tag: 'span', style: 'caption', text }
    : { tag: 'p', style: 'body', text }
})
</script>
