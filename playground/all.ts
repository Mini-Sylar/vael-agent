// Renders every catalog component through the bridge, with sample props made from its schema, one app per component.
// window.__report lists, per component, errors, warnings and whether anything drew.
import { createApp, h } from 'vue'
import 'vael-ui/style.css'
import { catalogDocument } from '../src/catalog'
import { SCREEN_COMPONENTS } from './screen-components'
import '../src/vue'
import A2uiNode from '../src/vue/A2uiNode.vue'
import { onRenderError } from '../src/render/useNode'
import { kitOf, preload } from '../src/render/catalog'
import { Surface } from '../src/render/surface'

type Schema = { $ref?: string; enum?: string[]; type?: string; anyOf?: unknown[] }
const ROWS = [1, 2, 3].map((i) => ({
  id: i,
  key: String(i),
  value: `v${i}`,
  label: `Item ${i}`,
  title: `Item ${i}`,
  name: `Item ${i}`,
  children: [],
  target: '.case',
}))

function sample(prop: string, s: Schema): unknown {
  const ref = s.$ref?.split('/').pop()
  if (ref === 'DynamicString') return 'Sample'
  if (ref === 'DynamicNumber') return 3
  if (ref === 'DynamicBoolean') return false
  // Plain values and item lists (a binding or written-out objects) bind to the sample rows.
  if (ref === 'DynamicValue' || s.anyOf) return { '@path': '/rows' }
  if (ref === 'ChildList' || ref === 'Child') return prop.endsWith('Template') ? 'cell' : ['child']
  if (s.enum) return s.enum[0]
  if (s.type === 'string') return 'id'
  return undefined
}

const report: Record<string, { errors: string[]; warnings: string[]; drew: boolean }> = {}
// The run being mounted; render errors land in its report.
let current: { errors: string[] } | null = null
onRenderError((e) => current?.errors.push(e.message.slice(0, 200)))
const root = document.getElementById('app')!
const kit = kitOf(SCREEN_COMPONENTS)
const components = catalogDocument(SCREEN_COMPONENTS).components as Record<
  string,
  { properties: Record<string, Schema>; required?: string[] }
>

const propsFor = (name: string) => {
  const entry = components[name]!
  const props: Record<string, unknown> = {}
  for (const p of entry.required ?? [])
    if (p !== 'component') props[p] = sample(p, entry.properties[p]!)
  if (entry.properties.text) props.text = 'Sample'
  if (entry.properties.trigger) props.trigger = ['child']
  return props
}

/** Mounts `name` (inside `parent`'s child list `slot`, when given) and records what happened under `key`. */
function run(key: string, name: string, parent?: { name: string; slot: string }) {
  const r = (report[key] = { errors: [] as string[], warnings: [] as string[], drew: false })
  const props = propsFor(name)
  const tree = parent
    ? [
        { id: 'root', component: parent.name, ...propsFor(parent.name), [parent.slot]: ['part'] },
        { id: 'part', component: name, ...props },
      ]
    : [{ id: 'root', component: name, ...props }]
  const surface = new Surface(`s-${key}`, () => {}, { kit })
  surface.data.set('/rows', ROWS)
  for (const c of [
    ...tree,
    { id: 'child', component: 'Text', text: 'Child' },
    { id: 'cell', component: 'Text', text: { '@path': 'label' } },
  ])
    if (!surface.put(c)) r.errors.push(`${c.id} (${c.component}) was not accepted`)
  const box = document.createElement('div')
  box.className = 'case'
  box.dataset.name = key
  root.append(box)
  const app = createApp({
    render: () => h(A2uiNode, { surface, id: 'root' }),
  })
  app.config.errorHandler = (e) =>
    void r.errors.push(String((e as Error)?.message ?? e).slice(0, 200))
  app.config.warnHandler = (msg) => void r.warnings.push(msg.slice(0, 200))
  current = r
  try {
    app.mount(box)
  } catch (e) {
    r.errors.push(`mount: ${String((e as Error).message).slice(0, 200)}`)
  }
}

// vael-ui's components load on first use; load them all before measuring.
await preload(Object.keys(components))
for (const name of Object.keys(components)) run(name, name)
// A part that must sit inside another says which in its error; try it in each of that parent's child lists.
for (const [name, r] of Object.entries({ ...report })) {
  const parent = r.errors.join(' ').match(/inside (?:an? )?<?([A-Z]\w+)>?/)?.[1]
  const entry = parent && components[parent]
  if (!entry) continue
  for (const slot of Object.keys(entry.properties).filter((k) =>
    entry.properties[k]!.$ref?.endsWith('/ChildList'),
  )) {
    run(`${name} in ${parent}.${slot}`, name, { name: parent, slot })
    if (!report[`${name} in ${parent}.${slot}`]!.errors.length) break
  }
}

setTimeout(() => {
  for (const box of document.querySelectorAll<HTMLElement>('.case')) {
    const r = report[box.dataset.name!]!
    r.drew = box.getBoundingClientRect().height > 0 || box.querySelector('*') !== null
    r.drew &&= !box.querySelector('.a2-pending') && !box.querySelector('.a2-failed')
  }
  ;(window as unknown as { __report: unknown }).__report = report
}, 1500)
