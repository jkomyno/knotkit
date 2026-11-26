import type { FigureLayout } from '../../../../scripts/demos/draw'
import { NARROW_FIGURE_LAYOUT, WIDE_FIGURE_LAYOUT, figureSvg } from '../../../../scripts/demos/svg'
import type { Figure } from '../../../../scripts/demos/types'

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

function variantOf(style: string, figure: Figure, idPrefix: string, layout: FigureLayout): RenderedVariant {
  const svg = figureSvg(figure, style, idPrefix, layout)
  const [, width = '4', height = '3'] = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg) ?? []

  return { svg, width: Number(width), height: Number(height) }
}

export function renderFigures(style: string, name: string, figures: readonly Figure[]): readonly RenderedFigure[] {
  return figures.map((figure) => ({
    id: figure.id,
    wide: variantOf(style, figure, `${name}-${figure.id}-`, WIDE_FIGURE_LAYOUT),
    narrow: variantOf(style, figure, `${name}-${figure.id}-narrow-`, NARROW_FIGURE_LAYOUT),
  }))
}
