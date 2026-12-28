// The A2UI catalog, framework-free: the basic catalog's layout parts + every generated vael-ui entry.
// Built from the plain API definitions, not `basicCatalog`, which carries Google's Lit elements.
import { Catalog } from '@a2ui/web_core/v1_0'
import doc from './generated/vael-catalog.json'
import { NONE, withOwn, type OwnEntries } from './app'
import { buildCatalog } from './catalog-build'

export { LAYOUT_NAMES } from './catalog-build'

/** A catalog document: JSON Schema for each component and function the model may use. */
export interface CatalogDocument {
  $schema: string
  $id: string
  catalogId: string
  title: string
  components: Record<
    string,
    { description?: string; properties: Record<string, any>; required?: string[] }
  >
  functions?: Record<string, object>
}

const built = new WeakMap<object, { catalog: Catalog<any>; document: CatalogDocument }>()
/** The full catalog: vael-ui, vael-agent's parts and the app's own components. Checks a call on the server. */
export function fullCatalog(own: OwnEntries = NONE) {
  let full = built.get(own)
  if (!full) {
    const document = withOwn(doc, own) as CatalogDocument
    built.set(own, (full = { catalog: buildCatalog(document), document }))
  }
  return full
}
/** The full catalog's document. */
export const catalogDocument = (own?: OwnEntries): CatalogDocument => fullCatalog(own).document
