// A screen's data: one JSON tree, with a Vue ref per path something reads.
import { shallowRef, type ShallowRef } from 'vue'

const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object'

/** A JSON Pointer as keys. Keys that reach a prototype are refused. */
function keysOf(path: string) {
  return path
    .split('/')
    .filter(Boolean)
    .map((raw) => {
      const key = raw.replace(/~([01])/g, (_, n) => (n === '1' ? '/' : '~'))
      if (/^(__proto__|constructor|prototype)$/.test(key))
        throw new Error(`"${key}" can't be used in a path.`)
      return key
    })
}
const normal = (path: string) => `/${path.split('/').filter(Boolean).join('/')}`

/** A copy of plain JSON, so a screen never writes into the app's own rows. */
function copy(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(copy)
  if (!isObject(v)) return v
  const proto = Object.getPrototypeOf(v)
  if (proto !== Object.prototype && proto !== null) return v
  const out: Record<string, unknown> = {}
  for (const [k, x] of Object.entries(v)) if (k !== '__proto__') out[k] = copy(x)
  return out
}
/** A new reference for a list or object that changed inside; what's in it keeps its identity. */
const renew = (v: unknown) =>
  Array.isArray(v) ? v.slice() : isObject(v) && !(v instanceof Date) ? { ...v } : v

export class DataModel {
  private root: unknown = {}
  private refs = new Map<string, ShallowRef<unknown>>()

  /** The value now, untracked: safe to call while rendering. */
  get(path: string): any {
    let v = this.root
    for (const key of keysOf(path)) {
      if (!isObject(v) || !Object.hasOwn(v, key)) return undefined
      v = v[key]
    }
    return v
  }

  /** The value, tracked: whatever reads it updates when this path changes. */
  read(path: string): unknown {
    const at = normal(path)
    let ref = this.refs.get(at)
    if (!ref) this.refs.set(at, (ref = shallowRef(this.get(at))))
    return ref.value
  }

  /** Writes a value, making the objects and lists on the way. null or undefined removes it. */
  set(path: string, value: unknown) {
    const keys = keysOf(path)
    const last = keys.pop()
    if (last === undefined) this.root = copy(value) ?? {}
    else {
      if (value == null && this.get(path) === undefined) return
      let v = this.root as Record<string, unknown>
      keys.forEach((key, i) => {
        const next = Object.hasOwn(v, key) ? v[key] : undefined
        if (next != null && !isObject(next))
          throw new Error(`${path} goes through "${key}", which is a plain value.`)
        v = (next ?? (v[key] = /^\d+$/.test(keys[i + 1] ?? last) ? [] : {})) as typeof v
      })
      if (Array.isArray(v) && !(/^\d+$/.test(last) && Number(last) <= 10_000))
        throw new Error(`${path}: "${last}" isn't a place in a list.`)
      if (value != null) v[last] = copy(value)
      else if (Array.isArray(v)) v[Number(last)] = undefined
      else delete v[last]
    }
    // The path itself, everything it is inside of, and everything inside it.
    const at = normal(path)
    for (const [p, ref] of this.refs)
      if (p === at || p === '/' || at === '/' || at.startsWith(`${p}/`) || p.startsWith(`${at}/`))
        ref.value = renew(this.get(p))
  }
}
