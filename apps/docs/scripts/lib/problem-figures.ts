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

import { NARROW_FIGURE_LAYOUT, WIDE_FIGURE_LAYOUT, figureSvg } from '../../../../scripts/demos/svg'
import type { Demo, Figure } from '../../../../scripts/demos/types'
import type { RenderedDemo, RenderedFigure, RenderedVariant } from '../../src/lib/demo-figures'
import { problemsRoot, repoRoot, type CatalogProblem } from './repo'

const style = readFileSync(path.join(repoRoot, 'scripts/demos/knotkit.mplstyle'), 'utf8')

/** Where a problem's rendered figures live, relative to the docs root. */
export const problemFiguresDirectory = 'public/data/problem-figures'

function variantOf(figure: Figure, idPrefix: string, layout: typeof WIDE_FIGURE_LAYOUT): RenderedVariant {
  const svg = figureSvg(figure, style, idPrefix, layout)
  const [, width = '4', height = '3'] = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg) ?? []
  return { svg, width: Number(width), height: Number(height) }
}

function figuresOf(name: string, figures: readonly Figure[]): readonly RenderedFigure[] {
  return figures.map((figure) => ({
    id: figure.id,
    wide: variantOf(figure, `${name}-${figure.id}-`, WIDE_FIGURE_LAYOUT),
    narrow: variantOf(figure, `${name}-${figure.id}-narrow-`, NARROW_FIGURE_LAYOUT),
  }))
}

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
      figures: figuresOf(problem.name, result.figures),
    }
    assets.push({
      path: `${problemFiguresDirectory}/${problem.name}.json`,
      contents: `${JSON.stringify(rendered, null, 2)}\n`,
    })
  }

  return assets
}
