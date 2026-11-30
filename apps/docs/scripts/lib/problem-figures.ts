/**
 * Draws a problem's demo figures once, at generate time.
 *
 * A problem demo reads its fixtures with Node APIs and `new URL('./fixtures/…',
 * import.meta.url)`, and Vite's build rewrites that URL to a path inside the
 * prerender output, so the demo cannot run while Astro renders a page. Running
 * it here, in Bun, keeps the URL pointing at the repository and draws each
 * figure once instead of once per page and per `.md` twin.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

import type { Demo } from '../../../../scripts/demos/types'
import { problemFiguresDirectory } from '../../src/lib/problem-figure-path'
import { renderFigures, type RenderedDemo } from '../../src/lib/render-figures'
import { docsRoot, problemsRoot, repoRoot, type CatalogProblem } from './repo'

const style = readFileSync(path.join(repoRoot, 'scripts/demos/knotkit.mplstyle'), 'utf8')

// A problem can import another problem's solver, test fixture, or recorded benchmark.
function figureCacheKey(): string | undefined {
  if (!Bun.which('git')) {
    return undefined
  }

  const inputs = [
    'problems',
    'packages',
    'scripts',
    'evidence/benchmarks',
    'bun.lock',
    'bunfig.toml',
    'tsconfig*.json',
    'package.json',
    'apps/docs/bun.lock',
    'apps/docs/package.json',
    'apps/docs/src/lib/render-figures.ts',
    'apps/docs/scripts/lib/problem-figures.ts',
  ]
  const files = Bun.spawnSync(
    ['git', 'ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', ...inputs],
    {
      cwd: repoRoot,
    },
  )

  if (files.exitCode !== 0) {
    return undefined
  }

  const hash = new Bun.CryptoHasher('sha256')

  hash.update(JSON.stringify([Bun.version, process.platform, process.arch]))

  for (const file of files.stdout.toString().split('\0').filter(Boolean).toSorted()) {
    const absolute = path.join(repoRoot, file)

    if (existsSync(absolute)) {
      hash
        .update(file)
        .update('\0')
        .update(Bun.SHA256.hash(readFileSync(absolute)))
    }
  }

  return hash.digest('hex')
}

/** One file per problem with a demo, holding the same shape `renderDemo` returns. */
export async function problemFigureAssets(
  problems: readonly CatalogProblem[],
): Promise<{ path: string; contents: string }[]> {
  const assets: { path: string; contents: string }[] = []
  const key = figureCacheKey()
  const directory = path.join(docsRoot, 'node_modules/.astro/problem-figures')

  mkdirSync(directory, { recursive: true })

  for (const problem of problems) {
    if (!problem.demo) {
      continue
    }

    const output = `${problemFiguresDirectory}/${problem.name}.json`
    const cache = path.join(directory, problem.name)

    if (key && existsSync(cache)) {
      const cached = readFileSync(cache, 'utf8')

      if (cached.startsWith(key + '\n')) {
        assets.push({ path: output, contents: cached.slice(key.length + 1) })
        continue
      }
    }

    const url = pathToFileURL(path.join(problemsRoot, problem.name, 'demo.ts')).href
    const { demo }: { readonly demo: Demo } = await import(url)
    const result = await demo.build()
    const rendered: RenderedDemo = {
      summary: result.summary,
      figures: renderFigures(style, problem.name, result.figures),
    }
    const contents = `${JSON.stringify(rendered, null, 2)}\n`

    assets.push({ path: output, contents })

    if (key) {
      const temporary = `${cache}.${process.pid}.tmp`

      writeFileSync(temporary, key + '\n' + contents)
      renameSync(temporary, cache)
    }
  }

  return assets
}
