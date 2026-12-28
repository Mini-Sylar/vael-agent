<template>
  <component :is="Tag" v-if="shown.kind === 'tag'" size="sm" :variant="shown.variant">{{
    shown.text
  }}</component>
  <span v-else :class="['a2-cell', `is-${shown.kind}`]">{{ shown.text }}</span>
</template>

<script setup lang="ts">
// A table cell with no template of its own: dates read as dates, codes ("in_progress") as a Tag,
// numbers line up, an empty value is a dash. So a table looks right even when the model writes none.
import { computed } from 'vue'
import { registry } from '../../render/catalog'
import { isCode, words } from '../../render/text'

// vael-ui's Tag, loaded on first use like every catalog component.
const Tag = registry.components.Tag
const props = defineProps<{
  value?: unknown
  /** Decimals every number in this column shows. */
  digits?: number
}>()

type Variant = 'muted' | 'success' | 'warning' | 'danger' | 'info'
const TONES: [RegExp, Variant][] = [
  [/^(done|complete|completed|closed|resolved|paid|active|approved|shipped|delivered)$/, 'success'],
  [/^(blocked|overdue|late|failed|urgent|critical|cancelled|canceled|rejected|lost)$/, 'danger'],
  [/^(high|pending|waiting|review|in_review|on_hold|at_risk|due)$/, 'warning'],
  [/^(in_progress|doing|started|open|new|scheduled)$/, 'info'],
]
const DATE = /^\d{4}-\d{2}-\d{2}(T[\d:.]+(Z|[+-][\d:]+)?)?$/
const thisYear = new Date().getUTCFullYear()

const shown = computed((): { kind: string; text: string; variant?: Variant } => {
  const v = props.value
  if (v == null || v === '') return { kind: 'empty', text: '—' }
  if (typeof v === 'boolean') return v ? { kind: 'text', text: '✓' } : { kind: 'empty', text: '—' }
  if (typeof v === 'number')
    return {
      kind: 'number',
      text: v.toLocaleString(undefined, {
        minimumFractionDigits: props.digits,
        maximumFractionDigits: props.digits ?? 3,
      }),
    }
  const s = String(v)
  if (DATE.test(s)) {
    const ms = Date.parse(s.length === 10 ? `${s}T00:00Z` : s)
    const d = new Date(ms)
    const timed = s.length > 10 && (d.getUTCHours() || d.getUTCMinutes())
    return {
      kind: 'date',
      text: new Intl.DateTimeFormat(undefined, {
        month: 'short',
        day: 'numeric',
        ...(d.getUTCFullYear() !== thisYear && { year: 'numeric' }),
        ...(timed ? { hour: 'numeric', minute: '2-digit' } : { timeZone: 'UTC' }),
      }).format(ms),
    }
  }
  // A lowercase code is a status or a level: a Tag in words.
  if (isCode(s)) {
    const key = s.replace(/-/g, '_')
    const variant = TONES.find(([re]) => re.test(key))?.[1] ?? 'muted'
    return { kind: 'tag', variant, text: words(s) }
  }
  return { kind: 'text', text: s }
})
</script>
