import { registerFonts, subplots } from 'mpl'
import type { Axes } from 'mpl'
import { interRegular } from 'mpl/fonts/inter-regular'
import { interSemibold } from 'mpl/fonts/inter-semibold'
import type { ComparisonFigure, Figure, Plot } from './types'

const style = await Bun.file(new URL('./knotkit.mplstyle', import.meta.url)).text()
const terminalStyle = await Bun.file(new URL('./terminal.mplstyle', import.meta.url)).text()
registerFonts(interRegular, interSemibold)

const COMPARISON_STYLES = [
  { linestyle: '-', marker: 'o', size: 8, width: 1.8 },
  { linestyle: '--', marker: '+', size: 6, width: 1 },
  { linestyle: ':', marker: 'D', size: 3.5, width: 1 },
  { linestyle: '-.', marker: '^', size: 5, width: 1 },
] as const

function draw(axis: Axes, plot: Plot): void {
  axis.set_xscale(plot.xScale ?? 'linear')
  axis.set_yscale(plot.yScale ?? 'linear')
  if (plot.yLimits !== undefined) {
    axis.set_ylim(plot.yLimits)
  }
  const lineCount = plot.series.filter(({ kind }) => kind === undefined || kind === 'line' || kind === 'step').length
  let lineIndex = 0
  for (const [index, series] of plot.series.entries()) {
    const { x, y, label } = series
    const color = `C${series.colorIndex ?? index}`
    switch (series.kind) {
      case 'bar':
        axis.bar(x, y, { color, label, width: 0.58 })
        break
      case 'scatter':
        axis.scatter(x, y, { color, label, s: 36, edgecolors: 'white', linewidths: 0.5 })
        break
      default: {
        const comparison = COMPARISON_STYLES[lineIndex++ % COMPARISON_STYLES.length]
        // Leave part of the first stroke and marker exposed wherever later curves coincide.
        const options =
          lineCount > 1
            ? {
                color,
                label,
                linestyle: comparison.linestyle,
                linewidth: axis.theme.lines.widthPt * comparison.width,
                marker: x.length <= 12 ? comparison.marker : 'None',
                markersize: comparison.size,
                markerfacecolor: 'none',
              }
            : { color, label, marker: series.kind !== 'step' && x.length <= 12 ? 'o' : 'None', markersize: 4 }
        if (series.kind === 'step') {
          axis.step(x, y, { ...options, where: 'post' })
        } else {
          axis.plot(x, y, options)
        }
      }
    }
  }
}

function drawPlot(axis: Axes, plot: Plot): void {
  draw(axis, plot)
  axis.set_title(plot.title)
  axis.set_xlabel(plot.xLabel)
  axis.set_ylabel(plot.yLabel)
  if (plot.xTicks !== undefined) {
    axis.set_xticks(plot.xTicks.map(({ value }) => value))
    axis.set_xticklabels(plot.xTicks.map(({ label }) => label))
  }
  if (plot.series.length > 1 && plot.legend !== false) {
    axis.legend({ loc: 'best' })
  }
}

export function renderImage(spec: Figure, mode: 'readme' | 'terminal' = 'readme'): Uint8Array {
  const styles = mode === 'terminal' ? [style, terminalStyle] : style
  if ('metrics' in spec) {
    return renderComparison(spec, styles)
  }
  const columns = spec.plots.length % 2 === 0 ? 2 : 1
  const rows = Math.ceil(spec.plots.length / columns)
  const [figure, axes] = subplots(rows, columns, {
    squeeze: false,
    style: styles,
    rc: { 'figure.figsize': [columns === 1 ? 7.2 : 10, rows * 3.25], 'figure.dpi': 140 },
  })
  for (const [index, axis] of axes.flat().entries()) {
    drawPlot(axis, spec.plots[index])
  }
  figure.tight_layout({ pad: 1.4 })
  return figure.toPNGSync({ colors: 256 })
}

function renderComparison(spec: ComparisonFigure, styles: string | readonly string[]): Uint8Array {
  const positions = spec.rows.map((_, index) => spec.rows.length - 1 - index)
  const [figure, [axes]] = subplots(1, 2, {
    squeeze: false,
    style: styles,
    rc: {
      'figure.figsize': [10.2, 2.2 + 0.3 * spec.rows.length],
      'figure.dpi': 160,
      'xtick.minor.size': 0,
      'ytick.major.size': 0,
    },
  })
  for (const [index, axis] of axes.entries()) {
    const metric = spec.metrics[index]
    if ('plot' in metric) {
      drawPlot(axis, metric.plot)
      continue
    }
    const { title, unit, ticks, scale } = metric
    const min = ticks[0]
    const max = ticks[ticks.length - 1]
    const right = scale === 'log' ? max * (max / min) ** 0.29 : max + (max - min) * 0.29
    axis.set_title(title)
    axis.set_xlabel(unit)
    axis.set_xscale(scale ?? 'linear')
    axis.set_xlim([min, right])
    axis.set_ylim([-0.65, spec.rows.length - 0.35])
    axis.set_xticks(ticks)
    axis.set_xticklabels(ticks.map(String))
    axis.set_yticks(positions)
    const showMethods = index === 0 || 'plot' in spec.metrics[0]
    axis.set_yticklabels(spec.rows.map(({ method }) => (showMethods ? method : '')))
    axis.grid(false)
    axis.grid(true, { axis: 'x' })
    for (const [row, { values }] of spec.rows.entries()) {
      const { value, label } = values[index]
      const y = positions[row]
      const color = `C${row}`
      axis.hlines(y, min, value, { colors: color, linewidth: 2, alpha: 0.6 })
      axis.scatter([value], [y], { color, s: 36, clip_on: false })
      axis.annotate(label, [0.99, y], {
        xycoords: ['axes fraction', 'data'],
        ha: 'right',
        va: 'center',
        color,
        fontsize: 11,
        fontweight: 'semibold',
      })
    }
  }
  figure.tight_layout({ pad: 1.2, w_pad: 2 })
  return figure.toPNGSync({ colors: 256 })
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
  draw(axis, plot)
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
  for (const value of y.ticks) {
    const row = projectTick(value, frame.ylim, plot.yScale, height)
    if (row !== undefined) {
      yTicks.set(height - 1 - row, formatTick(value))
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
        if (alpha >= 62) {
          dots |= BRAILLE_DOTS[dot]
          if (alpha > strongest) {
            strongest = alpha
            pixel = offset
          }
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
  if (plot.series.length > 1 && plot.legend !== false) {
    rows.push('', ...plot.series.map(({ label }, index) => indent + ink(colors[index], '⠿') + ' ' + label))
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
