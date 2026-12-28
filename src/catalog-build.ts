// Builds the A2UI catalog the server checks calls with, from the generated document.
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

// Functions run on the page (render/functions.ts); here they are only shapes to check a call by.
// No `regex`: a bad pattern from the model can freeze the tab.
const FUNCTIONS = BASIC_FUNCTIONS.filter((fn) => fn.name !== 'regex')

export const buildCatalog = (document: { components: object; functions?: object }) => {
  const parsed = Catalog.fromJson(document as never)
  const own = [...parsed.functions.values()].map((api) => ({
    name: api.name,
    schema: argsSchema((document.functions as Record<string, any>)[api.name]),
    returnType: api.returnType,
    execute: () => undefined,
  }))
  return new Catalog(
    CATALOG_ID,
    '1.0',
    [...LAYOUT, ...parsed.components.values()] as never,
    [...FUNCTIONS, ...own] as never,
  )
}
