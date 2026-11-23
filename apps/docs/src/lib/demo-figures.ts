/**
 * Runs a module's demo (packages/<name>/demo.ts) and draws its figures as
 * interactive SVG. The same code renders the default figure at build time and
 * re-renders it in a Web Worker when the reader changes an input, so the page
 * and the README PNG come from one demo.
 */
import style from '../../../../scripts/demos/knotkit.mplstyle?raw'
import { figureSvg } from '../../../../scripts/demos/svg'
import type { Demo, DemoValues } from '../../../../scripts/demos/types'

const loaders = import.meta.glob<{ readonly demo: Demo }>('../../../../packages/*/demo.ts')

function loaderOf(name: string): (() => Promise<{ readonly demo: Demo }>) | undefined {
  return loaders[`../../../../packages/${name}/demo.ts`]
}

export function hasDemo(name: string): boolean {
  return loaderOf(name) !== undefined
}

export async function loadDemo(name: string): Promise<Demo> {
  const load = loaderOf(name)
  if (load === undefined) {
    throw new Error(`knotkit/${name} has no demo.ts`)
  }
  return (await load()).demo
}

export interface RenderedFigure {
  readonly id: string
  readonly svg: string
  readonly width: number
  readonly height: number
}

export interface RenderedDemo {
  readonly summary: readonly string[]
  readonly figures: readonly RenderedFigure[]
}

/** `choice`: an index into `demo.choices`, for demos whose scenarios are fixed presets. */
export async function renderDemo(name: string, values?: DemoValues, choice?: number): Promise<RenderedDemo> {
  const demo = await loadDemo(name)
  const build = choice === undefined ? demo.build : demo.choices?.[choice]?.build
  if (build === undefined) {
    throw new Error(`knotkit/${name} has no scenario ${String(choice)}`)
  }
  const result = await build(values)
  return {
    summary: result.summary,
    figures: result.figures.map((figure) => {
      const svg = figureSvg(figure, style, `${name}-${figure.id}-`)
      const [, width = '4', height = '3'] = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg) ?? []
      return { id: figure.id, svg, width: Number(width), height: Number(height) }
    }),
  }
}
