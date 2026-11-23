/**
 * The browser and docs entry to the demo renderer: the same figures as the
 * README PNGs, drawn as annotated SVG that mpl/interactive makes hoverable.
 */
import { registerSidecar } from 'mpl'
import { sidecar } from 'mpl/annotate'
import { figureOf, type FigureLayout } from './draw'
import type { Figure } from './types'

registerSidecar(sidecar)

/**
 * The width, in inches, of the variant the docs site shows below 40rem. Narrower
 * than a phone's content column at any type size, so a figure never scrolls sideways.
 */
export const NARROW_FIGURE_WIDTH = 4.4

/** The layout of the wide variant: panels stack in one column, so labels stay legible at docs width. */
export const WIDE_FIGURE_LAYOUT: FigureLayout = { columns: 1 }

/** The layout of the narrow variant: one column on a phone-width canvas, with comparison metrics stacked. */
export const NARROW_FIGURE_LAYOUT: FigureLayout = {
  columns: 1,
  stackedMetrics: true,
  width: NARROW_FIGURE_WIDTH,
}

/** One figure as an inline SVG, drawn with `style` (the text of knotkit.mplstyle). */
export function figureSvg(
  figure: Figure,
  style: string,
  idPrefix: string,
  layout: FigureLayout = WIDE_FIGURE_LAYOUT,
): string {
  return figureOf(figure, style, layout).toSVG({ interactive: true, idPrefix })
}
