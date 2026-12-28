<template>
  <NoResults :data="items" v-if="!columns.length" />
  <div v-else v-scroll-mask.x class="a2-compare">
    <table :style="{ minInlineSize: `${columns.length * 132}px` }">
      <colgroup>
        <col v-for="(_, i) in columns" :key="i" />
      </colgroup>
      <thead>
        <tr>
          <th v-for="(c, i) in columns" :key="i" scope="col">
            <span class="a2-compare-title">{{ textOf(c, title) }}</span>
            <span v-if="textOf(c, description)" class="a2-compare-description">{{
              textOf(c, description)
            }}</span>
          </th>
        </tr>
      </thead>
      <tbody v-for="r in rows" :key="r.field.field" :class="{ 'is-same': r.same }">
        <tr>
          <th :colspan="columns.length" scope="rowgroup">{{ r.field.label }}</th>
        </tr>
        <tr>
          <td v-if="r.same" :colspan="columns.length">
            <CellValue
              :value="r.values[0]!.value"
              :digits="r.values[0]!.digits"
              :format="r.field.format"
              :currency="r.field.currency"
            />
          </td>
          <template v-else>
            <td v-for="(v, i) in r.values" :key="i" :class="{ 'is-best': v.best }">
              <CellValue
                :value="v.value"
                :digits="v.digits"
                :format="r.field.format"
                :currency="r.field.currency"
              />
              <span v-if="v.share != null" class="a2-compare-bar" aria-hidden="true">
                <span :style="{ inlineSize: `${v.share * 100}%` }" />
              </span>
            </td>
          </template>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<script setup lang="ts">
// Two to four items side by side. What differs comes first, each value in its column; what is the
// same is said once, across all of them, so the eye only stops where there is a choice to make.
import { computed } from 'vue'
import { vScrollMask } from 'vael-ui'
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
