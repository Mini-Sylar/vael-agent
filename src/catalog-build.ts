// Builds an A2UI catalog from a generated document. Shared by the server's full catalog and the
// page's copy; it imports neither document, so the page never downloads the server's.
import {
  Catalog,
  ColumnApi,
  DividerApi,
  ImageApi,
  ListApi,
  RowApi,
  TextApi,
  BASIC_FUNCTIONS,
} from '@a2ui/web_core/v1_0'
import { z } from 'zod'
import { PART_IMPLEMENTATIONS } from './parts/functions'
import { CATALOG_ID } from './ids'

const LAYOUT = [RowApi, ColumnApi, ListApi, TextApi, DividerApi, ImageApi]

/** The A2UI basic catalog parts used for layout; renderers draw these themselves. */
export const LAYOUT_NAMES = LAYOUT.map((api) => api.name) as readonly string[]

const argsSchema = (fn: { properties: { args: { properties: object; required?: string[] } } }) => {
  const { properties, required = [] } = fn.properties.args
  return z.object(
    Object.fromEntries(
      Object.keys(properties).map((k) => [k, required.includes(k) ? z.any() : z.any().optional()]),
    ),
  )
}

// Formats as models write them, in the TR35 tokens web_core reads: it knows only E and EEEE
// ("EEE" printed "SatSatSat"), and "ddd" (Moment's weekday) printed "055".
const weekday = (format: unknown) =>
  typeof format === 'string'
    ? format
        .replace(/d{3,}/g, (d) => (d.length >= 4 ? 'EEEE' : 'E'))
        .replace(/E+/g, (e) => (e.length >= 4 ? 'EEEE' : 'E'))
        .replace(/Y+/g, (y) => y.toLowerCase())
        .replace(/D{1,2}/g, (d) => d.toLowerCase())
    : format
const FUNCTIONS = BASIC_FUNCTIONS.map((fn) =>
  fn.name === 'formatDate'
    ? {
        ...fn,
        execute: (args: any, ...rest: any[]) =>
          (fn.execute as any)({ ...args, format: weekday(args.format) }, ...rest),
      }
    : fn,
)

/** A catalog from a generated document: the full one on the server, the page's copy without prose in the browser. */
export const buildCatalog = (document: { components: object; functions?: object }) => {
  const parsed = Catalog.fromJson(document as never)
  // The document's functions are only shapes; each gets its implementation here.
  const own = [...parsed.functions.values()].map((api) => ({
    name: api.name,
    // web_core checks the arg names against this; the values are checked by the implementation.
    schema: argsSchema((document.functions as Record<string, any>)[api.name]),
    returnType: api.returnType,
    execute: (
      args: Record<string, unknown>,
      context: { set(path: string, value: unknown): void },
    ) => PART_IMPLEMENTATIONS[api.name]!(args, context),
  }))
  return new Catalog(
    CATALOG_ID,
    '1.0',
    [...LAYOUT, ...parsed.components.values()] as never,
    [...FUNCTIONS, ...own] as never,
  )
}
