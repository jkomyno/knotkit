/**
 * Runs a module's demo (packages/<name>/demo.ts) and draws its figures as
 * interactive SVG. The same code renders the default figure at build time and
 * re-renders it in a Web Worker when the reader changes an input, so the page
 * and the README PNG come from one demo.
 *
 * Every figure is drawn twice: wide, for the page above 40rem, and narrow, for
 * the page below it. Both are in the HTML, so the CSS breakpoint picks one and
 * nothing shifts when it does.
 */
import style from '../../../../scripts/demos/knotkit.mplstyle?raw'
import type { FigureLayout } from '../../../../scripts/demos/draw'
import { NARROW_FIGURE_LAYOUT, WIDE_FIGURE_LAYOUT, figureSvg } from '../../../../scripts/demos/svg'
import type { Demo, DemoValues, Figure } from '../../../../scripts/demos/types'

const loaders = import.meta.glob<{ readonly demo: Demo }>('../../../../packages/*/demo.ts')

function loaderOf(name: string): (() => Promise<{ readonly demo: Demo }>) | undefined {
  return loaders[`../../../../packages/${name}/demo.ts`]
}

export async function loadDemo(name: string): Promise<Demo> {
  const load = loaderOf(name)
  if (load === undefined) {
    throw new Error(`knotkit/${name} has no demo.ts`)
  }
  return (await load()).demo
}

/** One drawing of a figure at one width: the interactive SVG and the viewBox it was drawn in. */
export interface RenderedVariant {
  readonly svg: string
  readonly width: number
  readonly height: number
}

export interface RenderedFigure {
  readonly id: string
  readonly wide: RenderedVariant
  readonly narrow: RenderedVariant
}

export interface RenderedDemo {
  readonly summary: readonly string[]
  readonly figures: readonly RenderedFigure[]
}

function variantOf(figure: Figure, idPrefix: string, layout: FigureLayout): RenderedVariant {
  const svg = figureSvg(figure, style, idPrefix, layout)
  const [, width = '4', height = '3'] = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg) ?? []
  return { svg, width: Number(width), height: Number(height) }
}

/** Draws the figures one demo build produced, wide and narrow. Shared with the build-only problem renderer. */
export function renderFigures(name: string, figures: readonly Figure[]): readonly RenderedFigure[] {
  return figures.map((figure) => ({
    id: figure.id,
    wide: variantOf(figure, `${name}-${figure.id}-`, WIDE_FIGURE_LAYOUT),
    narrow: variantOf(figure, `${name}-${figure.id}-narrow-`, NARROW_FIGURE_LAYOUT),
  }))
}

/** `choice`: an index into `demo.choices`, for demos whose scenarios are fixed presets. */
export async function renderDemo(name: string, values?: DemoValues, choice?: number): Promise<RenderedDemo> {
  const demo = await loadDemo(name)
  const build = choice === undefined ? demo.build : demo.choices?.[choice]?.build
  if (build === undefined) {
    throw new Error(`knotkit/${name} has no scenario ${String(choice)}`)
  }
  const result = await build(values)
  return { summary: result.summary, figures: renderFigures(name, result.figures) }
}
