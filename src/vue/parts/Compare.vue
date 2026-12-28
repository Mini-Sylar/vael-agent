<template>
  <NoResults :data="items" v-if="!columns.length" />
  <div v-else v-scroll-mask.x class="a2-compare">
    <table
      role="table"
      :style="{ '--a2-columns': columns.length, minInlineSize: `${columns.length * 132}px` }"
    >
      <thead role="rowgroup">
        <tr role="row">
          <th v-for="(c, i) in columns" :key="i" role="columnheader">
            <span class="a2-compare-title">{{ textOf(c, title) }}</span>
            <span v-if="textOf(c, description)" class="a2-compare-description">{{
              textOf(c, description)
            }}</span>
          </th>
        </tr>
      </thead>
      <tbody role="rowgroup">
        <tr v-for="r in rows" :key="r.field.field" role="row" :class="{ 'is-same': r.same }">
          <th role="rowheader">{{ r.field.label }}</th>
          <td v-for="(v, i) in r.values" :key="i" role="cell" :class="{ 'is-best': v.best }">
            <CellValue
              :value="v.value"
              :digits="v.digits"
              :format="r.field.format"
              :currency="r.field.currency"
            />
            <span v-if="v.day != null" class="a2-compare-away">{{ ` ${away(v.day)}` }}</span>
            <span v-if="v.share != null && !r.same" class="a2-compare-bar" aria-hidden="true">
              <span :style="{ inlineSize: `${v.share * 100}%` }" />
            </span>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<script setup lang="ts">
// Two to four items side by side. What differs comes first; what is the same follows, quieter but
// still in every column, so nothing reads as missing. Roles are written out: the rows are grids.
import { computed } from 'vue'
import { vScrollMask } from 'vael-ui'
import { away } from '../../render/value'
import { compareRows, fieldsOf, itemsOf, textOf } from '../../render/views'
import CellValue from './CellValue.vue'
import NoResults from './NoResults.vue'

const props = defineProps<{
  items?: unknown
  title?: string
  description?: string
  fields?: unknown
}>()
const columns = computed(() => itemsOf(props.items).slice(0, 4))
const rows = computed(() =>
  compareRows(
    columns.value,
    fieldsOf(props.fields, columns.value, [props.title, props.description]),
  ),
)
</script>
