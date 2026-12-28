// What a screen tells vael-agent/devtools, when that is open: nothing listens otherwise, and it costs nothing.
import type { Query } from './ids'
import type { Surface } from './render/surface'

export type DevEvent =
  | {
      type: 'call'
      surface: Surface
      /** Every call so far, the last one this screen's. */
      calls: readonly unknown[]
      done: boolean
      check?: (args: unknown, options: { previous: readonly unknown[] }) => Promise<unknown>
    }
  | {
      type: 'query'
      surface: Surface
      query: Query
      rows: number | null
      ms: number
      error?: string
    }
  | { type: 'action'; surface: Surface; name: string; values: unknown; ms: number; error?: string }
  | { type: 'failed'; surface: Surface; id: string; message: string }
  | { type: 'close'; surface: Surface }

/** On the page's global, so it is one listener however many copies of the module a bundler makes. */
export const DEVTOOLS = Symbol.for('vael-agent.devtools')
type Listener = ((event: DevEvent) => void) | undefined
export const tell = (event: DevEvent) =>
  (globalThis as unknown as Record<symbol, Listener>)[DEVTOOLS]?.(event)
