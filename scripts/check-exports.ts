// Fails unless every value vael-ui exports is accounted for: a catalog component, or an entry in
// ./vael-coverage.ts. Also fails on stale entries and on a `uses` that src/ never names.
import ts from 'typescript'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { COVERAGE } from './vael-coverage'
import { PART_COMPONENTS } from '../src/parts/schema'

const require = createRequire(import.meta.url)
const root = require.resolve('vael-ui/package.json').replace(/package\.json$/, '')
const ENTRIES = ['index', 'vapor/index', 'motion/index', 'resolver/index', 'nuxt/index']

function valueExports(file: string) {
  const program = ts.createProgram([file], { skipLibCheck: true, noEmit: true })
  const checker = program.getTypeChecker()
  const sym = checker.getSymbolAtLocation(program.getSourceFile(file)!)
  if (!sym) return []
  return checker
    .getExportsOfModule(sym)
    .filter((s) => {
      const t = s.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(s) : s
      return !!(t.flags & ts.SymbolFlags.Value)
    })
    .map((s) => (s.name === 'default' ? `default (${file.split(/[\\/]dist[\\/]/)[1]})` : s.name))
}

const exported = new Map<string, string>()
for (const e of ENTRIES)
  for (const name of valueExports(`${root}dist/${e}.d.ts`))
    if (!exported.has(name)) exported.set(name, e)

// Catalog components, by their vael-ui name.
const catalog = JSON.parse(
  readFileSync(new URL('../src/generated/vael-catalog.json', import.meta.url), 'utf8'),
)
const VUE_NAME: Record<string, string> = { TableColumn: 'Column' }
const inCatalog = new Set(
  Object.keys(catalog.components)
    .filter((n) => !(n in PART_COMPONENTS))
    .map((n) => VUE_NAME[n] ?? n),
)

// Every word in src/, for the `uses` claims.
const words = new Set<string>()
const walk = (dir: string) => {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f)
    if (statSync(p).isDirectory()) walk(p)
    else if (/\.(ts|json|vue)$/.test(f))
      for (const w of readFileSync(p, 'utf8').match(/\w+/g) ?? []) words.add(w)
  }
}
walk(fileURLToPath(new URL('../src', import.meta.url)))

const problems: string[] = []
for (const [name, entry] of exported) {
  const c = COVERAGE[name]
  if (inCatalog.has(name) && c) problems.push(`${name} is in the catalog; drop its coverage entry.`)
  else if (!inCatalog.has(name) && !c)
    problems.push(
      `${name} (vael-ui/${entry.replace(/\/?index$/, '')}) isn't accounted for. Add it to the catalog or scripts/vael-coverage.ts.`,
    )
  if (c && 'uses' in c && !words.has(name))
    problems.push(`${name} says it's used, but src/ never names it.`)
}
for (const name of Object.keys(COVERAGE))
  if (!exported.has(name))
    problems.push(`${name} is in vael-coverage.ts but vael-ui doesn't export it.`)
for (const name of inCatalog)
  if (!exported.has(name)) problems.push(`Catalog component ${name} isn't a vael-ui export.`)

const kinds = { catalog: inCatalog.size, uses: 0, engine: 0, app: 0, no: 0 }
for (const c of Object.values(COVERAGE)) kinds[Object.keys(c)[0] as keyof typeof kinds]++
console.log(
  `${exported.size} vael-ui exports: ${kinds.catalog} in the catalog, ${kinds.uses} used by parts, ${kinds.engine} engines, ${kinds.app} the app's, ${kinds.no} not for agents`,
)
if (problems.length) {
  console.log(problems.join('\n'))
  process.exit(1)
}
