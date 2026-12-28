<template>
  <DevPanel v-if="mounted" />
</template>

<script setup lang="ts">
// Only on the page: the server draws nothing.
import { onMounted, shallowRef } from 'vue'
import '../../render/devtools.css'
import DevPanel from './DevPanel.vue'

const mounted = shallowRef(false)
onMounted(() => (mounted.value = true))
</script>
