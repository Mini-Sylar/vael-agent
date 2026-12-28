// The one thing an app writes: its data, its actions and its own components, in a file the server and
// the page both import. The server gets the tool and the prompt from it; the page passes it to AgentScreen.
// The prompt and the checks load on first use, so the page never downloads them.
import { renderTool } from './tool'
import { ownEntries } from './app'
import { readCall, screenOf } from './changes'

/** A field's kind, or the values it can hold. The model filters by these, and they sort in this order. */
export type FieldKind =
  | 'text'
  | 'number'
  | 'boolean'
  | 'date'
  | 'money'
  | 'percent'
  | readonly string[]

/** A prop on one of your components: its kind, or a list of the values it takes. */
export type PropKind =
  | 'text'
  | 'number'
  | 'boolean'
  | 'date'
  | 'value'
  | 'action'
  | 'children'
  | readonly string[]

/** A prop with more to say than its kind. */
export type PropOptions =
  | {
      type: 'number'
      /** What it is for, when its name doesn't say. The model reads this. */
      description?: string
      min?: number
      max?: number
    }
  | {
      type: 'date'
      description?: string
      /** YYYY-MM-DD. */
      min?: string
      max?: string
    }
  | { type: Exclude<PropKind, 'number' | 'date'>; description?: string }

export interface CatalogSource {
  /** What one row is, for the model: "One row per stay." */
  description: string
  fields: Record<string, FieldKind>
}

export interface CatalogComponent {
  /** What it shows and when to use it. The model reads this to pick it. */
  description: string
  props: Record<string, PropKind | PropOptions>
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

export interface CheckOptions {
  /** The conversation's earlier calls to the tool, refused ones too: their arguments, as text or parsed. */
  previous?: readonly unknown[]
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
  /**
   * Checks a call to the tool. Return the result to the model, which fixes any errors.
   * `previous`: the calls before it, oldest first, so the model can send only what changes.
   */
  check(args: unknown, options?: CheckOptions): Promise<CheckResult>
  /** The system prompt that teaches the model your screens, data and actions. */
  prompt(options?: { locale?: string; today?: string }): Promise<string>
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
  const own = ownEntries(components)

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
    async check(args, { previous = [] } = {}) {
      // Read before anything waits: the app may add this call to the same list.
      const call = readCall(args)
      const screen = screenOf([...previous.map(readCall), call])
      if (!screen)
        return {
          ok: false,
          errors: [
            call
              ? `There is no screen "${call.surfaceId}" to change. Send the whole screen, without "update".`
              : 'The arguments are not a JSON object.',
          ],
        }
      // No screen is this big; checking one could use up the server's memory.
      if (JSON.stringify(screen).length > 300_000)
        return { ok: false, errors: ['The screen is too large. Show fewer components.'] }
      const { validateRender } = await import('./validate')
      const result = validateRender(screen, {
        sent: call?.update
          ? new Set((Array.isArray(call.components) ? call.components : []).map((c) => c?.id))
          : undefined,
        sources: options.sources,
        actions: Object.keys(options.actions ?? {}),
        own,
      })
      return result.ok ? { ok: true } : { ok: false, errors: result.errors }
    },
    async prompt({ locale = 'en', today = new Date().toISOString().slice(0, 10) } = {}) {
      const { systemPrompt } = await import('./prompt')
      return systemPrompt({ sources: describe(options.sources), today, locale, instructions, own })
    },
  }
}
