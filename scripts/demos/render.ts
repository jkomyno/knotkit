import { subplots } from 'mpl'
import { drawMarks, figureOf } from './draw'
import type { Figure, Plot } from './types'

const [style, terminalStyle] = await Promise.all([
  Bun.file(new URL('./knotkit.mplstyle', import.meta.url)).text(),
  Bun.file(new URL('./terminal.mplstyle', import.meta.url)).text(),
])

export function renderImage(spec: Figure, mode: 'readme' | 'terminal' = 'readme'): Uint8Array {
  return figureOf(spec, mode === 'terminal' ? [style, terminalStyle] : style).toPNGSync({ colors: 256 })
}

export function renderTerminalPlot(plot: Plot, columns: number): readonly string[] {
  const gutter = 9
  const width = columns - gutter - 1
  const height = Math.min(13, Math.max(9, Math.round(width / 5)))
  const [figure, axis] = subplots({
    style,
    rc: {
      'figure.figsize': [(2 * width) / 72, (4 * height) / 72],
      'figure.dpi': 72,
      'figure.facecolor': 'none',
      'savefig.facecolor': 'none',
      'axes.facecolor': 'none',
      'axes.spines.left': false,
      'axes.spines.bottom': false,
      'axes.grid': false,
      'lines.linewidth': 0.85,
      'xtick.labelsize': 8,
      'xtick.color': '#00000000',
      'ytick.labelsize': 6,
      'ytick.color': '#00000000',
    },
  })

  drawMarks(axis, plot)
  axis.tick_params({ which: 'both', left: false, bottom: false, labelleft: false, labelbottom: false })
  figure.subplots_adjust({ left: 0, right: 1, bottom: 0, top: 1 })
  const canvas = figure.toRGBA()
  const { frame, x, y } = figure.meta[0]
  const colors = plot.series.map(({ colorIndex }, index) => colorIndex ?? index)
  const cycle = axis.theme.axes.cycle
  const palette = colors.map((color) => {
    const { hex } = cycle[color % cycle.length]

    return [
      Number.parseInt(hex.slice(1, 3), 16),
      Number.parseInt(hex.slice(3, 5), 16),
      Number.parseInt(hex.slice(5, 7), 16),
    ]
  })
  const xTicks = plot.xTicks ?? x.ticks.map((value) => ({ value, label: formatTick(value) }))
  const yTicks = new Map<number, string>()
  const yTickMarks = plot.yTicks ?? y.ticks.map((value) => ({ value, label: formatTick(value) }))

  for (const { value, label } of yTickMarks) {
    const row = projectTick(value, frame.ylim, plot.yScale, height)

    if (row !== undefined) {
      yTicks.set(height - 1 - row, label.length < gutter - 1 ? label : `${label.slice(0, gutter - 3)}…`)
    }
  }

  const rows = [plot.title, plot.yLabel]

  for (let row = 0; row < height; row++) {
    const label = yTicks.get(row)

    let line = label === undefined ? `${' '.repeat(gutter)}│` : `${label.padStart(gutter - 1)} ┤`

    for (let column = 0; column < width; column++) {
      let dots = 0
      let strongest = 0
      let pixel = 0

      for (let dot = 0; dot < BRAILLE_DOTS.length; dot++) {
        const dx = dot % 2
        const dy = Math.floor(dot / 2)
        const offset = 4 * ((4 * row + dy) * canvas.w + 2 * column + dx)
        const alpha = canvas.px[offset + 3]

        if (alpha < 62) {
          continue
        }

        dots |= BRAILLE_DOTS[dot]

        if (alpha > strongest) {
          strongest = alpha
          pixel = offset
        }
      }

      line +=
        dots === 0 ? ' ' : ink(colors[nearestColor(canvas.px, pixel, palette)], String.fromCharCode(0x2800 + dots))
    }

    rows.push(line.trimEnd())
  }

  const rule = Array<string>(width).fill('─')

  let labels = ''

  for (const { value, label } of xTicks) {
    const position = projectTick(value, frame.xlim, plot.xScale, width)

    if (position === undefined || label.length > width) {
      continue
    }

    const start = Math.max(0, Math.min(width - label.length, Math.round(position - label.length / 2)))

    if (labels.length !== 0 && labels.length >= start) {
      continue
    }

    rule[position] = '┬'
    labels = labels.padEnd(start) + label
  }

  const indent = ' '.repeat(gutter + 1)

  rows.push(`${' '.repeat(gutter)}└${rule.join('')}`, indent + labels, indent + plot.xLabel)
  const keyed = new Map<string, number>()

  for (const [index, { label }] of plot.series.entries()) {
    if (!keyed.has(label)) {
      keyed.set(label, colors[index])
    }
  }

  if (keyed.size > 1 && keyed.size <= 8) {
    rows.push('', ...[...keyed].map(([label, color]) => indent + ink(color, '⠿') + ' ' + label))
  }

  return rows
}

// Unicode Braille dot bits in raster order, left-to-right and top-to-bottom.
const BRAILLE_DOTS = [1, 8, 2, 16, 4, 32, 64, 128]
const TERMINAL_COLORS = [94, 92, 93, 95, 91, 96]

function ink(index: number, text: string): string {
  return `\u001b[${TERMINAL_COLORS[index % TERMINAL_COLORS.length]}m${text}\u001b[39m`
}

function nearestColor(pixels: Uint8Array, offset: number, palette: readonly (readonly number[])[]): number {
  const red = pixels[offset]
  const green = pixels[offset + 1]
  const blue = pixels[offset + 2]

  let nearest = 0
  let distance = Infinity

  for (const [index, [r, g, b]] of palette.entries()) {
    const candidate = (r - red) ** 2 + (g - green) ** 2 + (b - blue) ** 2

    if (candidate < distance) {
      distance = candidate
      nearest = index
    }
  }

  return nearest
}

function projectTick(
  value: number,
  [lower, upper]: readonly [number, number],
  scale: Plot['xScale'],
  cells: number,
): number | undefined {
  if (value < lower || value > upper) {
    return undefined
  }

  const fraction =
    scale === 'log'
      ? (Math.log(value) - Math.log(lower)) / (Math.log(upper) - Math.log(lower))
      : (value - lower) / (upper - lower)

  return Math.min(cells - 1, Math.floor(fraction * cells))
}

function formatTick(value: number): string {
  const magnitude = Math.abs(value)

  return magnitude !== 0 && (magnitude >= 10_000 || magnitude < 0.001)
    ? value.toExponential(1).replace('.0e', 'e').replace('e+', 'e')
    : Number(value.toPrecision(5)).toString()
}
