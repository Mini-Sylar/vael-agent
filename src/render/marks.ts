// A Canvas mark's link to its Canvas: the scales, its item index, and where it reports its extent.
import { inject, onBeforeUnmount, watchEffect } from 'vue'
import { BASE_PATH, MARKS, SCALES, itemIndex, type MarkExtent } from './keys'

export function useMark(name: string, extent: () => Omit<MarkExtent, 'index'>) {
  const scales = inject(SCALES, null)
  if (!scales) throw new Error(`${name} must be inside a Canvas.`)
  const base = inject(BASE_PATH, () => '/')
  const marks = inject(MARKS, null)
  const index = () => itemIndex(base())
  const self = {}
  watchEffect(() => marks?.set(self, { ...extent(), index: index() }))
  onBeforeUnmount(() => marks?.delete(self))
  return { scales, index, self }
}
