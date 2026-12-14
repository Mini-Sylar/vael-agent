<template>
  <template v-if="has(from)">
    <div
      v-tooltip="tooltip ? { content: tooltip, follow: true } : null"
      :class="[
        'a2-bar',
        `is-${kind}`,
        editable && 'is-editable',
        resize.isDragging.value && 'is-dragging',
      ]"
      :style="box"
      :role="onClick || editable ? 'button' : undefined"
      :tabindex="onClick || editable ? 0 : undefined"
      :aria-label="tooltip || text"
      @pointerdown="editable && resize.onMovePointerdown($event)"
      @keydown="onKey"
      @click="!resize.isDragging.value && onClick?.()"
    >
      <span v-if="text && inside" class="a2-bar-text">{{ text }}</span>
      <template v-if="editable">
        <span
          class="a2-bar-handle is-start"
          @pointerdown.stop="resize.onHandlePointerdown($event, 'start')"
        />
        <span
          class="a2-bar-handle is-end"
          @pointerdown.stop="resize.onHandlePointerdown($event, 'end')"
        />
      </template>
    </div>
    <!-- A label that doesn't fit inside sits beside the mark instead of being cut. -->
    <span v-if="text && !inside" :class="['a2-bar-outside', `is-${kind}`]" :style="outsideBox">{{
      text
    }}</span>
  </template>
</template>

<script setup lang="ts">
// One mark, drawn by the Canvas's axes: a span from x to x2 (a booking, a trip), a milestone (x
// alone on time), a cell (x alone on a band), a column (y on a linear axis) or a bar from 0 on a
// linear x. A date fills its whole day, so a booking ending on the 5th ends at the end of the 5th.
import { computed, ref, watch } from 'vue'
import { useResizable, vTooltip } from 'vael-ui'
import { toneVar } from '../../render/canvas'
import { useMark } from '../../render/marks'

defineOptions({ inheritAttrs: false })
const props = defineProps<{
  x?: unknown
  x2?: unknown
  y?: unknown
  y2?: unknown
  text?: string
  tone?: string
  opacity?: number
  tooltip?: string
  editable?: boolean
  /** As a prop, so the bar knows a change has somewhere to go. */
  onChange?: (change: { x: unknown; x2: unknown }) => void
  onClick?: () => void
}>()

// A booking with no start is a milestone on its end date; one with neither isn't drawn.
const has = (v: unknown) => v != null && v !== ''
const from = computed(() => (has(props.x) ? props.x : props.x2))
const to = computed(() => (has(props.x) && has(props.x2) ? props.x2 : undefined))

const { scales, index, self } = useMark('Bar', () => ({
  x: from.value,
  x2: to.value,
  y: props.y,
  y2: props.y2,
  text: props.text,
  lane: true,
}))

const kind = computed(() => {
  const s = scales.value
  if (s.yLinear) return 'column'
  if (to.value == null) return s.continuous ? 'milestone' : 'cell'
  // A linear x with no time is an amount: a bar from its start, like a chart's.
  return s.continuous && s.step === undefined ? 'amount' : 'span'
})

// Live px while dragging; the data takes over again once the change is saved.
const left = ref(0)
const size = ref(0)
watch(
  () => [from.value, to.value, scales.value],
  () => {
    const s = scales.value
    left.value = s.x0(from.value)
    size.value = to.value != null ? Math.max(4, s.x1(to.value) - left.value) : s.cell
  },
  { immediate: true },
)
// A bar with somewhere to save its change is editable; `editable` alone can't save.
const canEdit = () => !!props.editable || !!props.onChange
const resize = useResizable(size, {
  offset: left,
  flip: false,
  min: () => scales.value.step ?? 8,
  step: () => scales.value.step,
  bounds: () => [0, scales.value.width],
  disabled: () => !canEdit() || kind.value !== 'span',
  onCommit: () =>
    props.onChange?.({
      x: scales.value.invertX(left.value),
      x2: scales.value.invertEnd(left.value + size.value),
    }),
})
const editable = computed(() => canEdit() && kind.value === 'span')
const onKey = (e: KeyboardEvent) => {
  if ((e.key === 'Enter' || e.key === ' ') && props.onClick) {
    e.preventDefault()
    props.onClick()
  } else if (editable.value) resize.onMoveKeydown(e)
}

const top = computed(() => scales.value.y(props.y, index(), self))
// Bars stay slim (at most 24 px), centred in their row.
const thick = computed(() => Math.min(24, scales.value.rowHeight - 12))
const MILESTONE = 12
const textWidth = computed(() => (props.text?.length ?? 0) * 6.5 + 16)
// Text sits inside a span or amount bar while it fits, inside a cell always.
const inside = computed(
  () =>
    kind.value === 'cell' ||
    ((kind.value === 'span' || kind.value === 'amount') && size.value >= textWidth.value),
)

const columnBox = computed(() => {
  const s = scales.value
  const w = Math.min(24, Math.max(4, (s.cell || 16) * 0.64))
  const a = s.y(props.y, 0)
  const b = s.y(has(props.y2) ? props.y2 : 0, 0)
  return { left: s.xc(from.value) - w / 2, width: w, top: Math.min(a, b), height: Math.abs(b - a) }
})

const box = computed(() => {
  const s = scales.value
  const tone = toneVar(props.tone)
  const style: Record<string, string> = { '--a2-tone': tone }
  if (props.opacity != null)
    style['--a2-fill'] =
      `color-mix(in oklab, ${tone} ${Math.round(Math.min(1, Math.max(0, props.opacity)) * 100)}%, var(--ui-surface))`
  const mid = top.value + s.rowHeight / 2
  const k = kind.value
  if (k === 'column') {
    const c = columnBox.value
    return {
      ...style,
      left: `${c.left}px`,
      width: `${c.width}px`,
      top: `${c.top}px`,
      height: `${Math.max(1, c.height)}px`,
    }
  }
  if (k === 'milestone')
    return {
      ...style,
      left: `${s.xc(from.value) - MILESTONE / 2}px`,
      top: `${mid - MILESTONE / 2}px`,
      width: `${MILESTONE}px`,
      height: `${MILESTONE}px`,
    }
  // A cell fills its band cell with a 2 px gap; a shade tints the fill, never the text.
  if (k === 'cell')
    return {
      ...style,
      left: `${left.value + 1}px`,
      width: `${Math.max(2, size.value - 2)}px`,
      top: `${top.value + 1}px`,
      height: `${s.rowHeight - 2}px`,
    }
  return {
    ...style,
    left: `${left.value}px`,
    width: `${size.value}px`,
    top: `${mid - thick.value / 2}px`,
    height: `${thick.value}px`,
  }
})

// Beside the mark: after a bar or milestone (before it when it would run past the end), above a column.
const outsideBox = computed(() => {
  const s = scales.value
  if (kind.value === 'column') {
    const c = columnBox.value
    return { left: `${c.left + c.width / 2}px`, top: `${c.top - 4}px` }
  }
  const mid = top.value + s.rowHeight / 2
  const start = kind.value === 'milestone' ? s.xc(from.value) - MILESTONE / 2 : left.value
  const end = kind.value === 'milestone' ? start + MILESTONE : left.value + size.value
  const fits = end + 8 + textWidth.value - 16 <= s.width || start - 8 - textWidth.value < 0
  return fits
    ? { left: `${end + 8}px`, top: `${mid}px` }
    : { left: `${start - 8}px`, top: `${mid}px`, transform: 'translate(-100%, -50%)' }
})
</script>
