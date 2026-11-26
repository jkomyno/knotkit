/**
 * Draws a problem's demo figures once, at generate time.
 *
 * A problem demo reads its fixtures with Node APIs and `new URL('./fixtures/…',
 * import.meta.url)`, and Vite's build rewrites that URL to a path inside the
 * prerender output, so the demo cannot run while Astro renders a page. Running
 * it here, in Bun, keeps the URL pointing at the repository and draws each
 * figure once instead of once per page and per `.md` twin.
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

import type { Demo } from '../../../../scripts/demos/types'
import { problemFiguresDirectory } from '../../src/lib/problem-figure-path'
import { renderFigures, type RenderedDemo } from '../../src/lib/render-figures'
import { problemsRoot, repoRoot, type CatalogProblem } from './repo'

const style = readFileSync(path.join(repoRoot, 'scripts/demos/knotkit.mplstyle'), 'utf8')

/** One file per problem with a demo, holding the same shape `renderDemo` returns. */
export async function problemFigureAssets(
  problems: readonly CatalogProblem[],
): Promise<{ path: string; contents: string }[]> {
  const assets: { path: string; contents: string }[] = []

  for (const problem of problems) {
    if (!problem.demo) {
      continue
    }

    const url = pathToFileURL(path.join(problemsRoot, problem.name, 'demo.ts')).href
    const { demo }: { readonly demo: Demo } = await import(url)
    const result = await demo.build()
    const rendered: RenderedDemo = {
      summary: result.summary,
      figures: renderFigures(style, problem.name, result.figures),
    }

    assets.push({
      path: `${problemFiguresDirectory}/${problem.name}.json`,
      contents: `${JSON.stringify(rendered, null, 2)}\n`,
    })
  }

  return assets
}
