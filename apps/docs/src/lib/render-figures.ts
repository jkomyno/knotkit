import type { FigureLayout } from '../../../../scripts/demos/draw'
import { NARROW_FIGURE_LAYOUT, WIDE_FIGURE_LAYOUT, figureSvg } from '../../../../scripts/demos/svg'
import type { Demo, DemoInput, Figure } from '../../../../scripts/demos/types'

/** One drawing of a figure at one width: the interactive SVG and the viewBox it was drawn in. */
interface RenderedVariant {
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

export interface StaticDemo extends RenderedDemo {
  readonly inputs?: readonly DemoInput[]
  readonly scenarios?: readonly { index: number; label: string }[]
}

/** Controls and matching scenario choices for the server-rendered default. */
export async function renderDefaultDemo(
  style: string,
  name: string,
  demo: Demo,
  showControls: boolean,
): Promise<StaticDemo> {
  const result = await demo.build()
  const rendered = { summary: result.summary, figures: renderFigures(style, name, result.figures) }

  if (!showControls) {
    return rendered
  }

  const inputs = demo.inputs ?? []
  const scenarios: { index: number; label: string }[] = []

  if (inputs.length === 0) {
    const ids = result.figures.map(({ id }) => id).join(' ')

    for (const [index, choice] of (demo.choices ?? []).entries()) {
      const scenario = await choice.build()

      if (scenario.figures.map(({ id }) => id).join(' ') === ids) {
        scenarios.push({ index, label: choice.label })
      }
    }
  }

  return { ...rendered, inputs, scenarios }
}
