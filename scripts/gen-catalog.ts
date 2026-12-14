// vael-ui's component-meta.json (vue-component-meta) → an A2UI v1.0 catalog. No component is named in the rules below.
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs'
import { basename, join, relative } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { CATALOG_ID } from '../src/tool'
import { PART_COMPONENTS, PART_FUNCTIONS } from '../src/parts/schema'

const META =
  process.env.VAEL_UI_META ??
  fileURLToPath(new URL('../../u-ui/docs/src/generated/component-meta.json', import.meta.url))
// vael-ui's source, for what the metadata leaves out: the shape a generic `T` must have.
const SRC =
  process.env.VAEL_UI_SRC ?? fileURLToPath(new URL('../../u-ui/packages/ui/src', import.meta.url))
const OUT = fileURLToPath(new URL('../src/generated/vael-catalog.json', import.meta.url))

type Prop = {
  name: string
  description: string
  type: string
  required: boolean
  global: boolean
  default?: string
  schema: any
}
type Event = { name: string; description: string; type: string }
type Slot = { name: string; description: string; type: string }
type Meta = Record<string, { props: Prop[]; events: Event[]; slots: Slot[] }>

// Policy, not per-component logic: app-level hosts, secrets and uploads never come from an agent.
const POLICY_SKIP = /Host$|^Toaster$|^PasswordInput$|^OtpInput$|^FileUpload$/
// Names the A2UI basic catalog already uses for layout.
const RENAME: Record<string, string> = { Column: 'TableColumn' }
// No onChange: typed or dragged values (per key, per frame), and overlay state that isn't a setting.
const NO_CHANGE =
  /^(Input|Textarea|ColorPicker|Resizable|Dialog|Drawer|Tour|CommandPalette|DataTable)$/
const SKIP_PROP =
  /^(as|ui|class|style|id|motion|teleportTo|beforeClose|forceMount|aria.*|loader.*|virtualize|filter)$/

const ref = (def: string, description?: string) => ({
  $ref: `common_types.json#/$defs/${def}`,
  ...(description ? { description } : {}),
})
const clean = (t: string) =>
  t
    .replace(/\s*\|\s*(undefined|null)\b/g, '')
    .replace(/^(undefined|null)\s*\|\s*/, '')
    .trim()
const first = (s: string) =>
  (s.split(/\n\n/)[0] ?? '')
    .replace(/\s*\n\s*/g, ' ')
    .replace(/`v-model[^`]*`/g, 'binding')
    .trim()
const camel = (s: string) => s.replace(/-(\w)/g, (_, c: string) => c.toUpperCase())
const on = (event: string) => `on${camel(event)[0]!.toUpperCase()}${camel(event).slice(1)}`
// Per item when the scope hands over one item of the generic type (`row: T`, `item: T`); other scopes only pass types back.
const perItem = (slot: Slot) => /:\s*T\s*[;}]/.test(slot.type) || valueScope(slot)
/** A named slot whose scope is plain values (a day cell's date): a template whose relative paths read them. */
const valueScope = (slot: Slot) =>
  slot.name !== 'default' &&
  slot.name !== 'trigger' &&
  /^\{.*\}$/.test(slot.type.trim()) &&
  slot.type
    .slice(1, -1)
    .split(';')
    .map((f) => f.split(':').slice(1).join(':').trim())
    .filter(Boolean)
    .every((t) =>
      /^(string|number|boolean|Date|null)( \| (string|number|boolean|Date|null))*$/.test(t),
    )
const scopeFields = (slot: Slot) =>
  slot.type
    .slice(1, -1)
    .split(';')
    .map((f) => f.split(':')[0]!.trim())
    .filter(Boolean)

/** A prop's JSON Schema from its TypeScript type, or null when an agent cannot set it. */
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? files(join(dir, e.name))
      : /\.(vue|ts)$/.test(e.name)
        ? [join(dir, e.name)]
        : [],
  )
let sources: { path: string; text: string }[] = []

/** The required fields of the interface a component's `T` extends (`T extends SelectButtonItem`), or null. */
function itemFields(component: string): string[] | null {
  const file = sources.find((f) => basename(f.path) === `${component}.vue`)
  const constraint = file && /generic="[^"]*?\bT extends (\w+)/s.exec(file.text)?.[1]
  if (!constraint) return null
  for (const f of sources) {
    const body = new RegExp(`export interface ${constraint}\\b[^{]*\\{([\\s\\S]*?)\\n\\}`).exec(
      f.text,
    )?.[1]
    if (body) return [...body.matchAll(/^ {2}(?:readonly )?(\w+):/gm)].map((m) => m[1]!)
  }
  return null
}

/** A list of items: bind it, or write the objects out in the shape the component needs (never bare strings). */
function itemList(component: string, p: Prop): object | null {
  const t = clean(p.type)
  if (!/^(readonly )?(\(?T\b|\w+<T>)/.test(t) || !/\[\]$/.test(t)) return null
  const fields = itemFields(component)
  if (!fields) return null
  const exact = /^(readonly )?T\[\]$/.test(t)
  return {
    anyOf: [
      ref('DataBinding'),
      { type: 'array', items: { type: 'object', ...(exact ? { required: fields } : {}) } },
    ],
    description: `${first(p.description)} Objects with ${fields.map((f) => `"${f}"`).join(', ')}; bind it or write it out.`,
    'x-item': fields,
  }
}

function propSchema(p: Prop, component = ''): object | null {
  const list = component ? itemList(component, p) : null
  if (list) return list
  // Drop the members an agent can't write (functions, components, elements) and keep the rest.
  const usable = (m: string) => !/=>|^\(|Component|HTMLElement|Element\b|Record</.test(m)
  const parts = clean(p.type)
    .split(/\s\|\s(?![^(<{]*[)>}])/)
    .filter(usable)
  if (!parts.length) return null
  const t = parts.join(' | ')
  if (p.schema?.kind === 'enum')
    p = { ...p, schema: { ...p.schema, schema: p.schema.schema.filter(usable) } }
  if (t === 'string') return ref('DynamicString', first(p.description))
  if (t === 'number') return ref('DynamicNumber', first(p.description))
  if (t === 'boolean') return ref('DynamicBoolean', first(p.description))
  if (/^keyof /.test(t)) return { type: 'string', description: first(p.description) }
  // String literal unions, spelled out or behind an alias (the schema lists the members).
  const members: string[] = (p.schema?.kind === 'enum' ? p.schema.schema : []).filter(
    (m: unknown) => m !== 'undefined',
  )
  if (members.length && members.every((m) => typeof m === 'string' && /^".*"$/.test(m)))
    return {
      type: 'string',
      enum: members.map((m) => m.slice(1, -1)),
      description: first(p.description),
    }
  // Arrays, generics and plain values bind to the data model.
  // An identity is a literal ("todo"), not something to bind.
  if (/^string \| number$|^number \| string$/.test(t))
    return ref('DynamicString', first(p.description))
  if (/\[\]$|^readonly |^[A-Z]$/.test(t))
    return ref('DynamicValue', `${first(p.description)} Bind to a data path.`)
  return null
}

export function buildCatalog(meta: Meta) {
  const components: Record<string, any> = {}
  for (const [vueName, c] of Object.entries(meta)) {
    if (POLICY_SKIP.test(vueName)) continue
    const model = new Set(
      c.events.filter((e) => e.name.startsWith('update:')).map((e) => e.name.slice(7)),
    )
    const name = RENAME[vueName] ?? vueName
    const properties: Record<string, any> = { component: { const: name } }
    const required = ['component']
    for (const p of c.props) {
      if (p.global || SKIP_PROP.test(p.name) || (p.name === 'open' && model.has('open'))) continue
      // A handle from a composable (`useSortableGroup()`) can't be written in JSON: the model names the group,
      // the renderer keeps one handle per name, and the list an item lands in runs `onTransfer`.
      const handle = /^(\w+)GroupHandle\b/.exec(p.type)?.[1]
      if (handle) {
        properties[p.name] = {
          type: 'string',
          description: `Any name. Every list with the same ${p.name} name is one board: items drag between them. Give each list its own groupId.`,
          'x-group': `use${handle}Group`,
        }
        properties.onTransfer = ref(
          'Action',
          'Fires on the list an item was dragged into from another list of its group, after both lists update. /event is {item, from, to, index}; from and to are groupIds. Save the move here.',
        )
        continue
      }
      // A v-model prop is always bindable, even when its type has no simpler schema (Date, number | null, a generic).
      // A Date can't be JSON: the model writes "2026-12-07" and the renderer converts both ways.
      const date = /\bDate\b/.test(p.type)
        ? {
            ...ref('DynamicValue', `${first(p.description)} An ISO date, "2026-12-07".`),
            'x-date': true,
          }
        : null
      const s =
        date ??
        propSchema(p, vueName) ??
        (model.has(p.name) ? ref('DynamicValue', first(p.description)) : null)
      if (!s) continue
      properties[p.name] = model.has(p.name)
        ? {
            ...s,
            description: `${(s as any).description ?? ''} Two-way: bind to a data path.`.trim(),
          }
        : s
      if (p.required) required.push(p.name)
    }
    // A2UI's common layout prop: the share of a Row's width (a Column's height) this takes.
    properties.weight = {
      type: 'number',
      description: 'Share of the free space in a Row or Column.',
    }
    for (const e of c.events) {
      if (e.name.startsWith('update:') && properties[e.name.slice(7)]) continue
      if (e.name.startsWith('update:') || /open-change|reach-end/.test(e.name)) continue
      properties[on(e.name)] = ref(
        'Action',
        `${first(e.description)} Its value is at /event while the action runs.`,
      )
    }
    // A setting that takes effect at once must tell the app; the renderer runs it after the update.
    // Only discrete changes: typing and dragging would save per key or per frame (a form's Button saves those).
    const changes = ['modelValue', ...model].find((m) => properties[m] && m !== 'open')
    if (changes && !properties.onChange && !NO_CHANGE.test(vueName))
      properties.onChange = {
        ...ref(
          'Action',
          `Runs after the user changes ${changes}; the new value is at /event. Use it to save at once, like a settings Switch.`,
        ),
        'x-change': changes,
      }
    properties.onClick ??= ref('Action', 'Runs when the component is clicked.')
    // Covers the page (modal), starts closed, has no trigger slot: a trigger the page wires to `open`.
    // Selects, split buttons and swipe rows draw their own control, so they get none.
    const open = c.props.find((p) => p.name === 'open')
    const covers = c.props.some((p) => p.name === 'modal' || p.name === 'closeOnOverlay')
    if (
      model.has('open') &&
      covers &&
      open?.default !== 'true' &&
      !c.slots.some((s) => s.name === 'trigger')
    )
      properties.trigger = {
        ...ref('ChildList', 'The Button (or any part) that opens it when clicked.'),
        'x-opens': true,
      }
    for (const s of c.slots) {
      if (s.name === 'default') {
        properties.children = ref('ChildList', first(s.description) || 'Content.')
        if (!properties.text)
          properties.text = ref('DynamicString', 'Plain text content, instead of children.')
      } else if (!perItem(s)) {
        properties[properties[camel(s.name)] ? `${camel(s.name)}Slot` : camel(s.name)] = ref(
          'ChildList',
          first(s.description),
        )
      } else {
        // A scoped slot draws per item: relative paths inside it read that item (the row, the node),
        // or the slot's own values (a day cell's date, as "2026-12-07").
        properties[`${camel(s.name)}Template`] = ref(
          'Child',
          valueScope(s) && !/:\s*T\s*[;}]/.test(s.type)
            ? `${first(s.description)} Relative paths inside read ${scopeFields(s).join(', ')}.`
            : `${first(s.description)} Relative paths inside read the item it draws.`,
        )
      }
    }
    components[name] = {
      type: 'object',
      description: describe(vueName),
      properties,
      required,
      additionalProperties: false,
    }
  }
  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $id: CATALOG_ID,
    catalogId: CATALOG_ID,
    protocolVersion: '1.0',
    title: 'vael-ui',
    // vael-agent's own parts (page shells, drawing) and functions, after vael-ui's components.
    components: { ...components, ...PART_COMPONENTS },
    functions: PART_FUNCTIONS,
  }
}

// Drops the prose fields only; a prop that happens to be called `description` stays.
const withoutProse = (o: any, inProps = false): any =>
  Array.isArray(o)
    ? o.map((x) => withoutProse(x))
    : o && typeof o === 'object'
      ? Object.fromEntries(
          Object.entries(o)
            .filter(([k, v]) => inProps || !(k === 'description' && typeof v === 'string'))
            .map(([k, v]) => [k, withoutProse(v, k === 'properties')]),
        )
      : o

// component-meta.json has no component summary; the docs' one-line description is used.
let docs: Record<string, string> = {}
const describe = (name: string) => docs[name] ?? name

if (import.meta.url === pathToFileURL(process.argv[1]!).href) {
  const meta = JSON.parse(readFileSync(META, 'utf8')) as Meta
  sources = files(SRC).map((path) => ({ path, text: readFileSync(path, 'utf8') }))
  try {
    const en = JSON.parse(
      readFileSync(
        fileURLToPath(new URL('../../u-ui/docs/src/locales/en.json', import.meta.url)),
        'utf8',
      ),
    )
    docs = { ...en.descriptions }
  } catch {}
  const catalog = buildCatalog(meta)
  mkdirSync(fileURLToPath(new URL('../src/generated', import.meta.url)), { recursive: true })
  writeFileSync(OUT, JSON.stringify(catalog, null, 2) + '\n')
  // The page only checks shapes, so its copy drops the prose the model reads.
  const page = withoutProse(catalog)
  // The page and the server must accept the same calls: same components, same props.
  for (const [name, c] of Object.entries<any>(catalog.components))
    for (const prop of Object.keys(c.properties))
      if (!(prop in page.components[name].properties))
        throw new Error(`The page catalog lost ${name}.${prop}`)
  writeFileSync(OUT.replace('.json', '.page.json'), JSON.stringify(page) + '\n')
  // One loader per vael-ui component, so a screen downloads only the components it uses.
  const vueName = Object.fromEntries(Object.entries(RENAME).map(([vue, a2ui]) => [a2ui, vue]))
  // Components src/vue already imports reuse that import: loading them by path as well only warns.
  const own = new Set(
    files(fileURLToPath(new URL('../src/vue', import.meta.url)))
      .map((path) => readFileSync(path, 'utf8'))
      .flatMap((text) => [...text.matchAll(/import \{([^}]+)\} from 'vael-ui'/g)])
      .flatMap((m) => m[1]!.split(',').map((s) => s.trim())),
  )
  const names = Object.keys(catalog.components).filter((name) => !(name in PART_COMPONENTS))
  const ownNames = names.filter((name) => own.has(vueName[name] ?? name))
  const loaders = names.map((name) =>
    ownNames.includes(name)
      ? `  ${name}: async () => ({ default: ${name} }),`
      : `  ${name}: () => import('vael-ui/components/${vueName[name] ?? name}'),`,
  )
  writeFileSync(
    fileURLToPath(new URL('../src/vue/vael-ui.ts', import.meta.url)),
    `// Generated by scripts/gen-catalog.ts: each vael-ui component the catalog names, loaded on first use.\n${ownNames.length ? `import { ${ownNames.join(', ')} } from 'vael-ui'\n\n` : ''}export const VAEL_UI = {\n${loaders.join('\n')}\n}\n`,
  )
  console.log(
    `${Object.keys(catalog.components).length} components, ${(JSON.stringify(catalog).length / 1024).toFixed(0)} kB → ${relative(process.cwd(), OUT)}`,
  )
}
