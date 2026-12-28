<template>{{ messages.combobox.empty }}</template>

<script setup lang="ts">
// What an empty table says when the model gave it nothing: "No results", in the app's own language.
import { useUiMessages } from 'vael-ui'

const messages = useUiMessages()
</script>
