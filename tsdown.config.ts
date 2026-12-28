import { dirname, resolve } from 'node:path'
import { defineConfig } from 'tsdown'
import type { Plugin } from 'rolldown'
import Vue from 'unplugin-vue/rolldown'

const compiler = { isProduction: true, template: { compilerOptions: { comments: false } } }

// The stylesheet ships as it is, imported by the renderers; the app's bundler loads it.
const keepCss: Plugin = {
  name: 'vael-agent:keep-css',
  resolveId: (source) => (source.endsWith('.css') ? { id: source, external: true } : null),
}

// The Vapor server build compiles only src/vapor's templates. Everything else it imports from the
// main build's files (dist/vapor-server sits where src/vapor does), so state stays one module.
const VAPOR = resolve('src/vapor')
const useMainBuild: Plugin = {
  name: 'vael-agent:use-main-build',
  resolveId(source, importer) {
    if (!importer || !source.startsWith('.')) return null
    const file = resolve(dirname(importer.split('?')[0]!), source)
    if (file.startsWith(VAPOR)) return null
    return {
      id: source.endsWith('.css') ? source : `${source.replace(/\.ts$/, '')}.js`,
      external: true,
    }
  },
}

export default defineConfig([
  // One file per source file, so what holds state (defineComponents, the registry) is one module
  // that every entry shares.
  {
    entry: {
      index: './src/index.ts',
      'vue/index': './src/vue/index.ts',
      'vapor/index': './src/vapor/index.ts',
      'vapor/root': './src/vapor/root.ts',
      'vue/devtools/index': './src/vue/devtools/index.ts',
      'vapor/devtools/index': './src/vapor/devtools/index.ts',
    },
    unbundle: true,
    format: 'esm',
    platform: 'neutral',
    plugins: [keepCss, Vue(compiler)],
    copy: [{ from: 'src/render/*.css', to: 'dist/render' }],
    dts: { tsc: { vue: true } },
    minify: true,
    publint: true,
  },
  // Vapor templates compiled for the server: Vapor's client output can't render there.
  {
    entry: {
      index: './src/vapor/index.ts',
      root: './src/vapor/root.ts',
      'devtools/index': './src/vapor/devtools/index.ts',
    },
    outDir: 'dist/vapor-server',
    unbundle: true,
    format: 'esm',
    platform: 'neutral',
    clean: false,
    plugins: [useMainBuild, Vue({ ...compiler, ssr: true })],
    dts: false,
    minify: true,
  },
])
