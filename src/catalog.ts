// The A2UI catalog, framework-free: the basic catalog's layout parts + every generated vael-ui entry.
// Built from the plain API definitions, not `basicCatalog`, which carries Google's Lit elements.
import { Catalog } from '@a2ui/web_core/v1_0'
import doc from './generated/vael-catalog.json'
import { appComponents, withAppComponents } from './app'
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

let built: { version: number; catalog: Catalog<any>; document: CatalogDocument } | null = null
/** The full catalog document: vael-ui, vael-agent's parts and the app's components. */
export function catalogDocument(): CatalogDocument {
  return fullCatalog().document
}
/** The full catalog: validate tool calls with it on the server. Rebuilt when the app adds components. */
export function fullCatalog(): { catalog: Catalog<any>; document: CatalogDocument } {
  const { version } = appComponents()
  if (built?.version !== version) {
    const document = withAppComponents(doc) as CatalogDocument
    built = { version, catalog: buildCatalog(document), document }
  }
  return built
}
