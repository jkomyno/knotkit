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
import type { Demo, DemoValues } from '../../../../scripts/demos/types'
import { renderDefaultDemo, renderFigures, type RenderedDemo } from './render-figures'

const loaders = import.meta.glob<{ readonly demo: Demo }>('../../../../packages/*/demo.ts')

function loaderOf(name: string): (() => Promise<{ readonly demo: Demo }>) | undefined {
  return loaders[`../../../../packages/${name}/demo.ts`]
}

async function loadDemo(name: string): Promise<Demo> {
  const load = loaderOf(name)

  if (load === undefined) {
    throw new Error(`knotkit/${name} has no demo.ts`)
  }

  return (await load()).demo
}

export async function liveDefaultDemo(name: string) {
  return renderDefaultDemo(style, name, await loadDemo(name), true)
}

/** `choice`: an index into `demo.choices`, for demos whose scenarios are fixed presets. */
export async function renderDemo(name: string, values?: DemoValues, choice?: number): Promise<RenderedDemo> {
  const demo = await loadDemo(name)
  const build = choice === undefined ? demo.build : demo.choices?.[choice]?.build

  if (build === undefined) {
    throw new Error(`knotkit/${name} has no scenario ${String(choice)}`)
  }

  const result = await build(values)

  return { summary: result.summary, figures: renderFigures(style, name, result.figures) }
}
