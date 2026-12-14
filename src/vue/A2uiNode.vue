<template>
  <Skeleton v-if="view.kind === 'pending'" class="a2-pending" />
  <p v-else-if="view.kind === 'failed'" class="a2-failed" role="status">{{ view.message }}</p>
  <template v-else-if="view.kind === 'component'">
    <span v-if="view.trigger" class="a2-trigger" @click="openTrigger">
      <A2uiNode
        v-for="c in view.trigger"
        :key="c.key"
        :surface="surface"
        :id="c.id"
        :base-path="c.basePath"
      />
    </span>
    <component :is="view.impl" v-bind="view.props">
      <template v-for="s in view.slots" :key="s.name" #[s.name]="scope">
        <template v-if="s.text != null">{{ s.text }}</template>
        <CellValue v-else-if="s.cell" :value="scope?.value" />
        <A2uiNode
          v-else-if="s.template"
          :surface="surface"
          :id="s.template"
          :base-path="itemPath(scope)"
        />
        <template v-else>
          <A2uiNode
            v-for="c in s.children"
            :key="c.key"
            :surface="surface"
            :id="c.id"
            :base-path="c.basePath"
          />
        </template>
      </template>
    </component>
  </template>
</template>

<script setup lang="ts">
// Draws one A2UI component and, through its slots, its children. The logic is in useNode.
import type { SurfaceModel } from '@a2ui/web_core/v1_0'
import { Skeleton } from 'vael-ui'
import CellValue from './parts/CellValue.vue'
import { useNode } from '../render/useNode'

defineOptions({ name: 'A2uiNode' })
const props = withDefaults(
  defineProps<{ surface: SurfaceModel<any, any>; id: string; basePath?: string }>(),
  { basePath: '/' },
)
const { view, itemPath, openTrigger } = useNode(props)
</script>
