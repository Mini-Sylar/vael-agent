<template>
  <NoResults v-if="!row" :data="item" />
  <article v-else class="a2-record">
    <header v-if="heading || line || state" class="a2-record-head">
      <div class="a2-record-heading">
        <h2 v-if="heading" class="a2-record-title">{{ heading }}</h2>
        <p v-if="line" class="a2-record-description">{{ line }}</p>
      </div>
      <CellValue v-if="state" :value="state" />
    </header>

    <div v-if="span" class="a2-span">
      <div class="a2-span-ends">
        <time :datetime="isoDay(span.first)">{{ longDay(span.first) }}</time>
        <time v-if="span.last > span.first" :datetime="isoDay(span.last)">{{
          longDay(span.last)
        }}</time>
        <span v-else class="a2-span-away">{{ away(span.away) }}</span>
      </div>
      <template v-if="span.last > span.first">
        <div class="a2-span-track" aria-hidden="true">
          <span class="a2-span-done" :style="{ inlineSize: `${span.done * 100}%` }" />
          <span
            v-if="span.done > 0 && span.done < 1"
            class="a2-span-now"
            :style="{ insetInlineStart: `${span.done * 100}%` }"
          />
        </div>
        <p :class="['a2-span-away', span.started && 'is-end']">{{ away(span.away) }}</p>
      </template>
    </div>

    <div v-if="parts.figures.length" class="a2-record-figures">
      <Stat
        v-for="f in parts.figures"
        :key="f.field"
        :label="f.label"
        :value="f.value as number"
        :format="f.format"
        :currency="f.currency"
      />
    </div>

    <dl v-if="parts.facts.length" class="a2-record-facts">
      <div v-for="f in parts.facts" :key="f.field" class="a2-record-fact">
        <dt>{{ f.label }}</dt>
        <dd>
          <CellValue :value="f.value" :format="f.format" :currency="f.currency" />
          <span v-if="f.day != null" class="a2-record-away">{{ ` ${away(f.day)}` }}</span>
        </dd>
      </div>
    </dl>

    <section v-for="f in parts.notes" :key="f.field" class="a2-record-note">
      <h3>{{ f.label }}</h3>
      <p>{{ f.value }}</p>
    </section>
    <slot />
  </article>
</template>

<script setup lang="ts">
// One item in full. Each fact is set by what it is: figures large, people with a face, dates with
// how far off they are, long text as a paragraph; its dates are a line with today on it.
import { computed } from 'vue'
import { away, dayText, isoDay } from '../../render/value'
import { fieldsOf, itemsOf, pick, recordFacts, spanOf, textOf } from '../../render/views'
import CellValue from './CellValue.vue'
import NoResults from './NoResults.vue'
import Stat from './Stat.vue'

const props = defineProps<{
  item?: unknown
  title?: string
  description?: string
  status?: string
  start?: string
  end?: string
  fields?: unknown
}>()
const row = computed(() => itemsOf(props.item)[0])
const heading = computed(() => textOf(row.value, props.title))
const line = computed(() => textOf(row.value, props.description))
const state = computed(() => pick(row.value, props.status))
const span = computed(() => spanOf(pick(row.value, props.start), pick(row.value, props.end)))
const parts = computed(() =>
  recordFacts(
    row.value ?? {},
    row.value
      ? fieldsOf(
          props.fields,
          [row.value],
          [props.title, props.description, props.status, props.start, props.end],
        )
      : [],
  ),
)
const longDay = (day: number) => dayText(day, { weekday: 'short', month: 'short', day: 'numeric' })
</script>
