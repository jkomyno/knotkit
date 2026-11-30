import { defineConfig } from 'tsdown'
import manifest from './package.json' with { type: 'json' }

const BUILD_PREFIX = './build/'
const ENTRY_SUFFIX = '.mjs'

/**
 * The export map is the one list of modules. Each `@knotkit/source` path is an entry, emitted where the
 * `import` condition of the same subpath says it ships.
 */
const subpaths = Object.entries(manifest.exports).filter(
  (entry): entry is [string, { '@knotkit/source': string; import: string }] => typeof entry[1] !== 'string',
)
const entry = Object.fromEntries(
  subpaths.map(([, conditions]) => [
    conditions.import.slice(BUILD_PREFIX.length, -ENTRY_SUFFIX.length),
    conditions['@knotkit/source'],
  ]),
)

export default defineConfig({
  entry,
  outDir: 'build',
  tsconfig: 'tsconfig.build.json',

  // A module imports its siblings as `knotkit/<name>`, the specifier a caller writes. Resolving that
  // self-reference to sources keeps every sibling inside the build graph, so the output links entry to entry.
  // The parser is an implementation detail of the `/wire` entrypoints: `zod/mini` is inlined into the chunk they
  // share, so the package installs with no dependencies. `onlyBundle` fails the build if anything else is inlined.
  deps: {
    alwaysBundle: [/^zod(\/|$)/],
    onlyBundle: ['zod'],
  },

  // One named chunk holds the parser, so `check:capabilities` can prove no main entrypoint reaches it.
  outputOptions: {
    advancedChunks: { groups: [{ name: 'zod', test: /[\\/]node_modules[\\/]zod[\\/]/ }] },
  },

  inputOptions: {
    resolve: { conditionNames: ['@knotkit/source', 'import', 'default'] },
  },

  outExtensions: () => ({
    js: '.mjs',
    dts: '.d.mts',
  }),

  format: ['esm'],
  dts: { sourcemap: false },
  clean: true,
  sourcemap: false,
  minify: false,
  target: 'es2024',

  attw: {
    entrypoints: subpaths.map(([subpath]) => subpath),
    enabled: true,
    level: 'error',
    profile: 'esm-only',
  },

  publint: {
    enabled: true,
    level: 'error',
  },
})
