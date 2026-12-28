<template>
  <div v-scroll-mask="'x'" class="a2-panes" @click="reveal"><slot /></div>
</template>

<script setup lang="ts">
// Side by side when there is room. Narrow (a phone, a chat), one pane at a time: swipe between
// them, and picking a row moves on to the pane it opens.
import { vScrollMask } from 'vael-ui'

function reveal(e: MouseEvent) {
  const panes = e.currentTarget as HTMLElement
  if (panes.scrollWidth <= panes.clientWidth) return
  const target = e.target as Element
  const pane = [...panes.children].find((p) => p.contains(target))
  const picked = target.closest('.a2-item, .a2-nav-item')
  const to = (picked && pane?.nextElementSibling) || pane
  to?.scrollIntoView({
    behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    inline: 'center',
    block: 'nearest',
  })
}
</script>
