// What the model writes is untrusted: something it read may have steered it. These rules hold on the
// page, whatever the server's check said, and the check tells the model about them.

/** The props that hold a picture's address. A browser loads it with no click. */
export const PICTURES: Record<string, string> = { Image: 'url', Avatar: 'src' }

/** Events nobody caused with a click or a key: they may change the screen, never run an app action. */
export const BY_ITSELF =
  /^on(Load|Error|AfterEnter|AfterLeave|ReachStart|ReachEnd|Scroll|Active|StepChange|Skip)$/

/** An address on another site, as far as its first characters tell: "https://…", "//…". */
export const isAway = (url: string) =>
  /^\s*([a-z][a-z\d+.-]*:|[\\/]{2})/i.test(url) && !isPlain(url)
/** An address that loads nothing from anywhere, or opens the person's own mail or phone. */
const isPlain = (url: string) => /^\s*(data:image\/|blob:|mailto:|tel:)/i.test(url)

/** Whether an address stays on this page's site. */
export function isHere(url: string) {
  if (isPlain(url)) return true
  try {
    const base = globalThis.document?.baseURI
    return base ? new URL(url, base).origin === location.origin : !isAway(url)
  } catch {
    return false
  }
}

// What an item can carry besides its own words: an element, its attributes, its look.
const LOOKS = new Set(['as', 'attrs', 'class', 'style', 'ui'])
const isColour = (v: unknown) =>
  typeof v === 'string' && /^[\w\s#%.,()/-]*$/.test(v) && !/url|image|src/i.test(v)

/** Items for a vael-ui component (menu rows, segments) without elements, attributes or styles of their own. */
export function plainItems(v: unknown): unknown {
  if (Array.isArray(v)) {
    let out: unknown[] | undefined
    v.forEach((x, i) => {
      const plain = plainItems(x)
      if (plain !== x) (out ??= v.slice())[i] = plain
    })
    return out ?? v
  }
  if (!v || typeof v !== 'object') return v
  let out: Record<string, unknown> | undefined
  for (const [k, x] of Object.entries(v)) {
    if (LOOKS.has(k) || (k === 'color' && !isColour(x)))
      delete (out ??= { ...v } as Record<string, unknown>)[k]
    else if (k === 'items' || k === 'children') {
      const plain = plainItems(x)
      if (plain !== x) (out ??= { ...v } as Record<string, unknown>)[k] = plain
    }
  }
  return out ?? v
}
