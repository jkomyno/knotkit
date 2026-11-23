/**
 * The browser and docs entry to the demo renderer: the same figures as the
 * README PNGs, drawn as annotated SVG that mpl/interactive makes hoverable.
 */
import { registerSidecar } from 'mpl'
import { sidecar } from 'mpl/annotate'
import { figureOf } from './draw'
import type { Figure } from './types'

registerSidecar(sidecar)

/**
 * One figure as an inline SVG, drawn with `style` (the text of knotkit.mplstyle). Panels stack in one column so
 * labels stay legible at docs width.
 */
export function figureSvg(figure: Figure, style: string, idPrefix: string): string {
  return figureOf(figure, style, { columns: 1 }).toSVG({ interactive: true, idPrefix })
}
