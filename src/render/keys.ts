// What both builds share by identity: injection keys and the names vael-agent draws itself.
import type { InjectionKey, Ref } from 'vue'
import type { Scales } from './canvas'

/** Each A2uiNode's data path, so a mark in a template knows which item (row) it draws. */
export const BASE_PATH: InjectionKey<() => string> = Symbol('a2-base-path')
/** Set where a parent already slides one highlight between the rows. */
export const ROW_HOVER: InjectionKey<boolean> = Symbol('a2-row-hover')
/** The Canvas's scales; marks give data values and read pixels here. */
export const SCALES: InjectionKey<Readonly<Ref<Scales>>> = Symbol('a2-canvas')
/** Where marks tell the Canvas their extent, for lanes and the row count. */
export const MARKS: InjectionKey<{
  set(mark: object, extent: MarkExtent): void
  delete(mark: object): void
  /** A Series' place among the Canvas's series, and how many there are: its default colour. */
  series(mark: object): { index: number; count: number }
}> = Symbol('a2-marks')

export interface MarkExtent {
  x: unknown
  x2?: unknown
  y: unknown
  y2?: unknown
  text?: string
  index: number
  /** Bars take a lane in a shared band row; labels and lines don't. */
  lane?: boolean
  /** A Series' points, so the Canvas can fit its domains to them. */
  xs?: unknown[]
  ys?: unknown[]
  /** A named Series, for the legend. */
  series?: { name: string; color: string }
}

/** The item a data path points at, as an index: "/plan/3" → 3. */
export const itemIndex = (path: string) => {
  const last = path.split('/').pop()
  return last && /^\d+$/.test(last) ? Number(last) : 0
}
