<template>
  <NoResults :data="items" v-if="!days.length" />
  <ol v-else v-hover-indicator="{ itemSelector: 'button.a2-item' }" class="a2-agenda">
    <template v-for="d in days" :key="d.key">
      <li v-if="d.free" class="a2-agenda-free" :style="{ blockSize: `${freeHeight(d.free)}px` }">
        <span>{{ daysSpan(d.freeFrom, d.freeFrom + d.free - 1) }}</span>
      </li>
      <li :class="['a2-agenda-day', d.today && 'is-today', d.past && 'is-past']">
        <time v-if="d.day != null" class="a2-agenda-date" :datetime="isoDay(d.day)">
          <span class="a2-agenda-weekday">{{ dayText(d.day, { weekday: 'short' }) }}</span>
          <span class="a2-agenda-number">{{ dayText(d.day, { day: 'numeric' }) }}</span>
          <span v-if="d.month" class="a2-agenda-month">{{
            dayText(d.day, { month: 'short' })
          }}</span>
        </time>
        <span v-else class="a2-agenda-date"><span class="a2-agenda-number">—</span></span>
        <div class="a2-agenda-rows">
          <ListItem
            v-for="r in d.rows"
            :key="r.key"
            :title="r.title"
            :description="r.description"
            :on-click="onSelect && (() => onSelect?.(r.item))"
          >
            <template v-if="r.status || person" #trailing>
              <CellValue v-if="r.status" :value="r.status" />
              <span v-if="person" class="a2-agenda-person">
                <template v-if="r.person">
                  <component :is="Avatar" :name="r.person" size="sm" />
                  <span class="a2-agenda-name" aria-hidden="true">{{ r.person }}</span>
                </template>
              </span>
            </template>
          </ListItem>
        </div>
      </li>
    </template>
  </ol>
</template>

<script setup lang="ts">
// Dated items by day. The rail is a scale: free days take up room, so a full week and an empty
// one look different before a word is read. Today is always on it.
import { computed } from 'vue'
import { vHoverIndicator } from 'vael-ui'
import { registry } from '../../render/catalog'
import { daysSpan, dayText, isoDay } from '../../render/value'
import { agendaDays, freeHeight, itemsOf } from '../../render/views'
import CellValue from './CellValue.vue'
import ListItem from './ListItem.vue'
import NoResults from './NoResults.vue'

const { Avatar } = registry.components
const props = defineProps<{
  items?: unknown
  date?: string
  end?: string
  title?: string
  description?: string
  status?: string
  person?: string
  onSelect?: (item: unknown) => void
}>()
const days = computed(() => agendaDays(itemsOf(props.items), props))
</script>
