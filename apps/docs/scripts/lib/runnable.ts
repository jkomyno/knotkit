/**
 * Builds the assets behind a guide page's Run button.
 *
 * Guides import `knotkit/<name>`, and knotkit is not on npm, so esm.sh cannot
 * serve it. This emits one self-contained browser ES module per specifier, from
 * the sources the `@knotkit/source` condition points at, and the page hands them
 * to esmwell as canonical module ids. The snippet itself is emitted per guide,
 * with its TypeScript stripped and its stated results instrumented.
 *
 * esmwell's project worker and module service worker are emitted the same way:
 * the published `.mjs` files import the bare `acorn` package, which a browser
 * cannot resolve without a bundler, so this bundles them instead of copying
 * them. Each lands in `public/run/esmwell/`, a directory of its own, because
 * the service worker registration owns its scope.
 *
 * Nothing here is committed: `public/run/` is derived on every `bun run
 * generate` and gitignored, like the figures and the benchmark JSON.
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'

import { parse } from 'acorn'
import { preProcessFile } from 'typescript'

import { guideVariants, runnerGuides, variantFile, variantRunKey } from '../../src/guides/catalog'
import { runnable, runnableModule } from '../../src/guides/runnable'
import { docsRoot, repoRoot, type CatalogModule } from './repo'

export interface RunnableAsset {
  /** Path relative to apps/docs, where `scripts/generate.ts` writes it. */
  readonly path: string
  readonly contents: string
}

/** What a guide or module page fetches to run (and optionally edit) its snippet. */
interface GuideRun {
  readonly entry: string
  readonly modules: Readonly<Record<string, string>>
  readonly source: string
}

const moduleRoot = 'knotkit/'
const assetDirectory = 'public/run'
const esmwellWorkers = [
  ['esmwell/project-worker-entry', `${assetDirectory}/esmwell/project-worker-entry.js`],
  ['esmwell/module-service-worker', `${assetDirectory}/esmwell/module-service-worker.js`],
] as const

/** The `knotkit/*` specifiers a snippet imports, in source order. */
function specifiersOf(snippet: string): string[] {
  return preProcessFile(snippet, true, false)
    .importedFiles.map(({ fileName }) => fileName)
    .filter((fileName) => fileName.startsWith(moduleRoot))
}

interface Node {
  readonly type?: string
  readonly kind?: string | undefined
  readonly name?: string | undefined
  readonly start?: number
  readonly [key: string]: unknown
}

function walk(node: unknown, visit: (node: Node) => void): void {
  if (node === null || typeof node !== 'object') {
    return
  }

  if (Array.isArray(node)) {
    for (const child of node) {
      walk(child, visit)
    }

    return
  }

  visit(node as Node)

  for (const [key, value] of Object.entries(node)) {
    if (key === 'loc' || key === 'start' || key === 'end') {
      continue
    }

    walk(value, visit)
  }
}

/**
 * esmwell rejects `var`, `eval`, and `Function` construction in submitted
 * source, and a bundle is submitted source. Bun's bundler marks hoisted module
 * bindings with `var`, so each keyword becomes `let`; the three rules are then
 * asserted on the result, so a change that introduces one fails the docs build
 * instead of failing a reader's click.
 */
function policyClean(entrypoint: string, code: string): string {
  const starts: number[] = []
  const violations: string[] = []

  walk(parse(code, { ecmaVersion: 2023, sourceType: 'module', allowHashBang: true }), (node) => {
    if (node.type === 'VariableDeclaration' && node.kind === 'var' && node.start !== undefined) {
      starts.push(node.start)
    }

    if (node.type === 'Identifier' && (node.name === 'eval' || node.name === 'Function')) {
      violations.push(`${node.name} on line ${code.slice(0, node.start ?? 0).split('\n').length}`)
    }
  })

  if (violations.length > 0) {
    throw new Error(`${entrypoint} cannot run under esmwell's policy: ${violations.join(', ')}`)
  }

  let rewritten = code

  for (const start of starts.toSorted((left, right) => right - left)) {
    rewritten = `${rewritten.slice(0, start)}let${rewritten.slice(start + 3)}`
  }

  return rewritten
}

async function bundle(entrypoint: string, root: string): Promise<string> {
  const knotkit = entrypoint.startsWith(moduleRoot)
  const result = await Bun.build({
    entrypoints: [entrypoint],
    root,
    target: 'browser',
    format: 'esm',
    splitting: false,
    throw: false,
    ...(knotkit ? { conditions: ['@knotkit/source'] } : {}),
  })
  const [output] = result.outputs

  if (!result.success || output === undefined) {
    throw new Error(`could not bundle ${entrypoint}:\n${result.logs.join('\n')}`)
  }

  return output.text()
}

/** One asset per specifier a guide or module example imports, one per runnable snippet, the esmwell workers, and the index. */
export async function buildRunnableAssets(
  catalogModules: readonly CatalogModule[] = [],
): Promise<readonly RunnableAsset[]> {
  const index: Record<string, GuideRun> = {}
  const assets: RunnableAsset[] = []
  const specifiers = new Set<string>()

  for (const guide of runnerGuides) {
    for (const variant of guideVariants) {
      const snippet = readFileSync(path.join(docsRoot, 'src/guides', variantFile(guide.slug, variant)), 'utf8')
      const key = variantRunKey(guide.slug, variant)
      const modules: Record<string, string> = { main: `guides/${key}.js` }

      for (const specifier of specifiersOf(snippet)) {
        specifiers.add(specifier)
        modules[specifier] = `${specifier}.js`
      }

      assets.push({ path: `${assetDirectory}/guides/${key}.js`, contents: runnable(snippet).source })
      index[key] = { entry: 'main', modules, source: snippet.trimEnd() }
    }
  }

  for (const module of catalogModules) {
    const example = module.examples[module.runnableExampleIndex]?.code

    if (example === undefined) {
      continue
    }

    const slug = `modules/${module.name}`
    const modules: Record<string, string> = { main: `${slug}.js` }

    for (const specifier of specifiersOf(example)) {
      specifiers.add(specifier)
      modules[specifier] = `${specifier}.js`
    }

    assets.push({ path: `${assetDirectory}/${slug}.js`, contents: runnableModule(example).source })
    index[slug] = { entry: 'main', modules, source: example.trimEnd() }
  }

  for (const specifier of [...specifiers].toSorted()) {
    const code = await bundle(specifier, repoRoot)

    assets.push({ path: `${assetDirectory}/${specifier}.js`, contents: policyClean(specifier, code) })
  }

  for (const [entrypoint, asset] of esmwellWorkers) {
    assets.push({ path: asset, contents: await bundle(entrypoint, docsRoot) })
  }

  assets.push({ path: `${assetDirectory}/guides.json`, contents: `${JSON.stringify(index, null, 2)}\n` })
  return assets
}
