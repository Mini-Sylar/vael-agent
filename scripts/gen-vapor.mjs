// src/vapor: src/vue's templates compiled for Vapor. Every SFC gets `vapor`; vael-ui imports take its
// Vapor build. The logic stays in src/render, one copy for both. Runs before dev, typecheck and pack.
import { cpSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const from = new URL('../src/vue', import.meta.url).pathname
const to = new URL('../src/vapor', import.meta.url).pathname
rmSync(to, { recursive: true, force: true })
cpSync(from, to, { recursive: true })

for (const name of readdirSync(to, { recursive: true, encoding: 'utf8' })) {
  const file = join(to, name)
  if (!/\.(vue|ts)$/.test(name)) continue
  let code = readFileSync(file, 'utf8')
    .replace(/from 'vael-ui'/g, "from 'vael-ui/vapor'")
    .replace(/import\('vael-ui\/components\//g, "import('vael-ui/vapor/components/")
    .replace(/import\('vael-ui\/chart'\)/g, "import('vael-ui/vapor/chart')")
    .replace(/\bdefineAsyncComponent\b/g, 'defineVaporAsyncComponent')
  if (name.endsWith('.vue'))
    code = /<script setup lang="ts">/.test(code)
      ? code.replace('<script setup lang="ts">', '<script setup lang="ts" vapor>')
      : `${code.trimEnd()}\n\n<script setup lang="ts" vapor></script>\n`
  writeFileSync(
    file,
    `${name.endsWith('.vue') ? '<!-- Generated from src/vue by scripts/gen-vapor.mjs. -->\n' : '// Generated from src/vue by scripts/gen-vapor.mjs.\n'}${code}`,
  )
}

// The changes page, for check:vapor.
const page = readFileSync(new URL('../playground/Changes.vue', import.meta.url), 'utf8')
  .replace('<script setup lang="ts">', '<script setup lang="ts" vapor>')
  .replace("from 'vael-ui'", "from 'vael-ui/vapor'")
  .replaceAll('../src/vue/', '../../src/vapor/')
writeFileSync(new URL('../playground/vapor/Changes.vue', import.meta.url), page)
console.log('src/vapor written')
