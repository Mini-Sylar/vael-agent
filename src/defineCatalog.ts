// The one thing an app writes: its data, its actions and its own components, in a file the server and
// the page both import. The server gets the tool and the prompt from it; the page passes it to AgentScreen.
// The prompt and the checks load on first use, so the page never downloads them.
import { renderTool } from './tool'
import { defineComponents } from './app'
import { bool, ids, num, oneOf, ref, str, value } from './parts/props'
import type { RenderInput } from './ids'

/** A field's kind, or the values it can hold (the model filters by these). */
export type FieldKind =
  | 'text'
  | 'number'
  | 'boolean'
  | 'date'
  | 'money'
  | 'percent'
  | readonly string[]

/** A prop on one of your components. */
export type PropKind =
  | 'text'
  | 'number'
  | 'boolean'
  | 'date'
  | 'value'
  | 'action'
  | 'children'
  | readonly string[]

export interface CatalogSource {
  /** What one row is, for the model: "One row per stay." */
  description: string
  fields: Record<string, FieldKind>
}

export interface CatalogComponent {
  /** What it shows and when to use it. The model reads this to pick it. */
  description: string
  props: Record<string, PropKind>
  /** Props the model must set. */
  required?: readonly string[]
}

export interface CatalogOptions<
  S extends Record<string, CatalogSource>,
  A extends Record<string, string>,
> {
  /** Your data, by name. Rows never go to the model: the page loads them with your own API calls. */
  sources: S
  /** What people can do on a screen, by name: "Confirms a pending booking. Values: id." */
  actions?: A
  /** Your own Vue components the model can place on a screen. */
  components?: Record<string, CatalogComponent>
  /** Anything else the model should know: naming, what never to show. */
  instructions?: string
}

export interface CheckResult {
  ok: boolean
  /** What the model must fix, when not ok. */
  errors?: string[]
}

export interface Catalog<
  S extends Record<string, CatalogSource> = Record<string, CatalogSource>,
  A extends Record<string, string> = Record<string, string>,
> {
  readonly sources: S
  readonly actions: A
  readonly components: Record<string, CatalogComponent>
  /** The tool to give your model: name, description and JSON Schema. */
  readonly tool: { name: string; description: string; inputSchema: Record<string, unknown> }
  /** Checks a call to the tool. Return the result to the model, which fixes any errors. */
  check(args: unknown): Promise<CheckResult>
  /** The system prompt that teaches the model your screens, data and actions. */
  prompt(options?: { locale?: string; today?: string }): Promise<string>
}

const propSchema = (kind: PropKind) => {
  if (typeof kind !== 'string') return oneOf([...kind], '')
  if (kind === 'number') return num('')
  if (kind === 'boolean') return bool('')
  if (kind === 'value') return value('')
  if (kind === 'action') return ref('Action', '')
  if (kind === 'children') return ids('')
  return str(kind === 'date' ? 'A date, YYYY-MM-DD.' : '')
}

const describe = (sources: Record<string, CatalogSource>) =>
  Object.entries(sources)
    .map(([name, s]) => {
      const fields = Object.entries(s.fields).map(([f, k]) =>
        typeof k === 'string' ? `${f} (${k})` : `${f} (${k.map((v) => `'${v}'`).join(' | ')})`,
      )
      return `- ${name}: ${s.description} Fields: ${fields.join(', ')}.`
    })
    .join('\n')

/**
 * Describes your data, actions and components once, for the server and the page.
 * @example
 * export const catalog = defineCatalog({
 *   sources: {
 *     bookings: {
 *       description: 'One row per stay.',
 *       fields: { guest: 'text', room: ['Garden 1', 'Loft'], checkIn: 'date' },
 *     },
 *   },
 *   actions: { confirmBooking: 'Confirms a pending booking. Values: id.' },
 * })
 */
export function defineCatalog<
  const S extends Record<string, CatalogSource>,
  const A extends Record<string, string> = {},
>(options: CatalogOptions<S, A>): Catalog<S, A> {
  const names = Object.keys(options.sources)
  const components = options.components ?? {}
  defineComponents(
    Object.fromEntries(
      Object.entries(components).map(([name, c]) => [
        name,
        {
          description: c.description,
          props: Object.fromEntries(Object.entries(c.props).map(([p, k]) => [p, propSchema(k)])),
          required: [...(c.required ?? [])],
        },
      ]),
    ),
  )

  // The tool only accepts your source names, so the model can't ask for one you don't have.
  const schema = renderTool.inputSchema as any
  const query = schema.properties.queries.items
  const tool = {
    name: renderTool.name,
    description: renderTool.description,
    inputSchema: {
      ...schema,
      properties: {
        ...schema.properties,
        queries: {
          ...schema.properties.queries,
          items: {
            ...query,
            properties: { ...query.properties, source: { type: 'string', enum: names } },
          },
        },
      },
    },
  }

  const actions = Object.entries(options.actions ?? {})
    .map(([name, doc]) => `- ${name}: ${doc}`)
    .join('\n')
  const instructions = [
    actions && `Actions this app handles from a screen:\n${actions}`,
    options.instructions,
  ]
    .filter(Boolean)
    .join('\n\n')

  return {
    sources: options.sources,
    actions: (options.actions ?? {}) as A,
    components,
    tool,
    async check(args) {
      const { validateRender } = await import('./validate')
      const result = validateRender(args as Partial<RenderInput>, {
        sources: names,
        actions: Object.keys(options.actions ?? {}),
      })
      return result.ok ? { ok: true } : { ok: false, errors: result.errors }
    },
    async prompt({ locale = 'en', today = new Date().toISOString().slice(0, 10) } = {}) {
      const { systemPrompt } = await import('./prompt')
      return systemPrompt({ sources: describe(options.sources), today, locale, instructions })
    },
  }
}
