<template>
  <Flex base="column" v-bind="$attrs"><slot /></Flex>
</template>

<script setup lang="ts">
import Flex from './Flex.vue'
defineOptions({ inheritAttrs: false })
</script>
