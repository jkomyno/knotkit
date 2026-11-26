import { registerFonts, subplots } from 'mpl'
import type { Axes } from 'mpl'
import { interRegular } from 'mpl/fonts/inter-regular'
import { interSemibold } from 'mpl/fonts/inter-semibold'
import type { ComparisonFigure, Figure, Plot, Scale, Series, Tick } from './types'

registerFonts(interRegular, interSemibold)

export type MplFigure = ReturnType<typeof subplots>[0]

interface Tones {
  readonly paper: string
  readonly text: string
  readonly muted: string
  readonly frame: string
}

interface Span {
  readonly low: number
  readonly high: number
}

const LABEL_GAP_PT = 11
const AXES_SHARE = 0.6
/** Room a title leaves for the y-axis labels and their pad, in points. */
const TITLE_INSET_PT = 46

function tonesOf(axis: Axes): Tones {
  const { theme } = axis
  const background = theme.figure.background

  return {
    paper: background.kind === 'solid' ? background.color.hex : '#ffffff',
    text: theme.text.color.hex,
    muted: theme.axes.labelColor.hex,
    frame: theme.axes.edge.hex,
  }
}

function isLine(series: Series): boolean {
  return series.kind === undefined || series.kind === 'line' || series.kind === 'step'
}

function colorOf(series: Series, index: number): string {
  return `C${series.colorIndex ?? index}`
}

export function drawMarks(axis: Axes, plot: Plot, tones?: Tones): void {
  axis.set_xscale(plot.xScale ?? 'linear')
  axis.set_yscale(plot.yScale ?? 'linear')

  if (plot.yLimits !== undefined) {
    axis.set_ylim(plot.yLimits)
  }

  const cased = tones !== undefined && plot.series.filter(isLine).length > 1

  for (const [index, series] of plot.series.entries()) {
    const { x, y } = series
    const color = colorOf(series, index)

    switch (series.kind) {
      case 'bar':
        axis.bar(x, y, { color, width: 0.62 })
        break
      case 'scatter':
        axis.scatter(x, y, {
          color,
          s: x.length > 40 ? 10 : 26,
          edgecolors: tones?.paper ?? 'none',
          linewidths: 0.6,
          zorder: 3,
        })
        break
      default: {
        const marked = series.kind !== 'step' && x.length <= 12
        const options = {
          color,
          marker: marked ? 'o' : 'None',
          markersize: 4.2,
          markeredgecolor: tones?.paper ?? color,
          markeredgewidth: 0.9,
          zorder: 3,
        }
        const stroke = (strokeStyle: Record<string, unknown>): void => {
          if (series.kind === 'step') {
            axis.step(x, y, { ...strokeStyle, where: 'post' })
          } else {
            axis.plot(x, y, strokeStyle)
          }
        }

        if (cased) {
          stroke({ color: tones.paper, linewidth: axis.theme.lines.widthPt + 2.4, zorder: 2.5 })
        }

        stroke(options)
      }
    }
  }
}

function dataSpan(plot: Plot, axis: 'x' | 'y'): Span {
  const scale = (axis === 'x' ? plot.xScale : plot.yScale) ?? 'linear'

  let low = Infinity
  let high = -Infinity

  for (const series of plot.series) {
    for (const value of axis === 'x' ? series.x : series.y) {
      if (scale === 'log' && value <= 0) {
        continue
      }

      const reach = series.kind === 'bar' && axis === 'x' ? 0.31 : 0

      low = Math.min(low, value - reach)
      high = Math.max(high, value + reach)
    }

    if (series.kind === 'bar' && axis === 'y' && scale === 'linear') {
      low = Math.min(low, 0)
      high = Math.max(high, 0)
    }
  }

  for (const band of plot.bands ?? []) {
    for (const value of axis === 'x' ? band.x : [...band.lower, ...band.upper]) {
      if (scale !== 'log' || value > 0) {
        low = Math.min(low, value)
        high = Math.max(high, value)
      }
    }
  }

  for (const reference of plot.references ?? []) {
    if (reference.axis === axis) {
      low = Math.min(low, reference.value)
      high = Math.max(high, reference.value)
    }
  }

  if (axis === 'y' && plot.yLimits !== undefined) {
    return { low: plot.yLimits[0], high: plot.yLimits[1] }
  }

  return { low, high }
}

function toUnit(value: number, scale: Scale): number {
  return scale === 'log' ? Math.log10(value) : value
}

function fromUnit(value: number, scale: Scale): number {
  return scale === 'log' ? 10 ** value : value
}

function viewLimits({ low, high }: Span, scale: Scale, anchoredAtZero: boolean): [number, number] {
  const lowUnit = toUnit(low, scale)
  const highUnit = toUnit(high, scale)
  const width = highUnit - lowUnit || Math.abs(highUnit) || 1
  const pad = width * 0.045

  return [anchoredAtZero && low === 0 ? 0 : fromUnit(lowUnit - pad, scale), fromUnit(highUnit + pad, scale)]
}

function niceStep(width: number, count: number): number {
  const raw = width / count
  const magnitude = 10 ** Math.floor(Math.log10(raw))
  const normalized = raw / magnitude

  return (normalized < 1.5 ? 1 : normalized < 3 ? 2 : normalized < 7 ? 5 : 10) * magnitude
}

function clean(value: number): number {
  return Number(value.toPrecision(12))
}

function rangeFrameTicks({ low, high }: Span, scale: Scale, data: readonly number[]): number[] {
  if (low === high || !Number.isFinite(low) || !Number.isFinite(high) || (scale === 'log' && low <= 0)) {
    return [low, high].filter(Number.isFinite)
  }

  const distinct = [...new Set(data)].toSorted((left, right) => left - right)

  if (distinct.length >= 2 && distinct.length <= 8) {
    const units = distinct.map((value) => toUnit(value, scale))
    const width = units[units.length - 1] - units[0]

    if (units.every((unit, index) => index === 0 || (unit - units[index - 1]) / width >= 0.08)) {
      return distinct
    }
  }

  let inner: number[] = []

  if (scale === 'log') {
    const decades = []

    for (let power = Math.ceil(Math.log10(low)); power <= Math.floor(Math.log10(high)); power++) {
      decades.push(10 ** power)
    }

    inner = decades.length >= 2 ? decades : []

    if (inner.length === 0) {
      for (let power = Math.floor(Math.log10(low)); power <= Math.ceil(Math.log10(high)); power++) {
        for (const multiple of [1, 2, 5]) {
          const value = clean(multiple * 10 ** power)

          if (value >= low && value <= high) {
            inner.push(value)
          }
        }
      }
    }

    const clear = (value: number): boolean =>
      Math.log10(value / low) >= 0.22 * Math.max(1, Math.log10(high / low) / 4) &&
      Math.log10(high / value) >= 0.22 * Math.max(1, Math.log10(high / low) / 4)

    return [low, ...inner.filter(clear), high]
  }

  const step = niceStep(high - low, data.length === 0 ? 3 : 4)

  for (let value = Math.ceil(low / step) * step; value <= high; value += step) {
    inner.push(clean(value))
  }

  return [low, ...inner.filter((value) => value - low >= 0.6 * step && high - value >= 0.6 * step), high]
}

const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumSignificantDigits: 3 })
const grouped = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 3 })
const integer = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })

function formatValue(value: number): string {
  const magnitude = Math.abs(value)

  let text: string

  if (magnitude >= 100_000) {
    text = compact.format(value)
  } else if (Number.isInteger(value)) {
    text = integer.format(value)
  } else if (magnitude !== 0 && magnitude < 0.001) {
    text = value.toExponential(1).replace('e', '×10^')
  } else {
    text = grouped.format(value)
  }

  return text.replace('-', '\u2212')
}

function axisFraction(value: number, [low, high]: readonly [number, number], scale: Scale): number {
  return (toUnit(value, scale) - toUnit(low, scale)) / (toUnit(high, scale) - toUnit(low, scale))
}

function spread(targets: readonly number[], gap: number): number[] {
  const order = targets.map((value, index) => ({ value, index })).toSorted((left, right) => left.value - right.value)
  const placed = order.map(({ value }) => value)

  for (let pass = 0; pass < 40; pass++) {
    let moved = false

    for (let index = 1; index < placed.length; index++) {
      const overlap = gap - (placed[index] - placed[index - 1])

      if (overlap > 1e-9) {
        placed[index - 1] -= overlap / 2
        placed[index] += overlap / 2
        moved = true
      }
    }

    if (!moved) {
      break
    }
  }

  const result = Array<number>(targets.length)

  for (const [rank, { index }] of order.entries()) {
    result[index] = placed[rank]
  }

  return result
}

function labelled(value: number): Tick {
  return { value, label: formatValue(value) }
}

const NOTE_PLACEMENTS = {
  above: { offset: [0, 14], ha: 'center', va: 'bottom' },
  below: { offset: [0, -14], ha: 'center', va: 'top' },
  left: { offset: [-10, 0], ha: 'right', va: 'center' },
  right: { offset: [10, 0], ha: 'left', va: 'center' },
  'above-right': { offset: [7, 7], ha: 'left', va: 'bottom' },
  'above-left': { offset: [-7, 7], ha: 'right', va: 'bottom' },
  'below-right': { offset: [7, -7], ha: 'left', va: 'top' },
  'below-left': { offset: [-7, -7], ha: 'right', va: 'top' },
} as const

/**
 * How many characters of a title fit across `widthPt`, taking Inter Semibold's
 * average glyph at about 0.55em.
 */
function titleBudget(widthPt: number, fontSize: number): number {
  return Math.max(12, Math.floor(widthPt / (fontSize * 0.55)))
}

/** Breaks a title at whitespace so a narrow canvas wraps it instead of running off its edge. */
function wrapTitle(title: string, widthPt: number, fontSize: number): string {
  const budget = titleBudget(widthPt, fontSize)

  if (title.length <= budget) {
    return title
  }

  const lines: string[] = []

  let line = ''

  for (const word of title.split(' ')) {
    if (line === '') {
      line = word
    } else if (`${line} ${word}`.length <= budget) {
      line = `${line} ${word}`
    } else {
      lines.push(line)
      line = word
    }
  }

  lines.push(line)
  return lines.join('\n')
}

function drawPlot(axis: Axes, plot: Plot, axesHeightPt: number, titleWidthPt?: number): number {
  const tones = tonesOf(axis)

  drawMarks(axis, plot, tones)
  const xScale = plot.xScale ?? 'linear'
  const yScale = plot.yScale ?? 'linear'
  const hasBars = plot.series.some(({ kind }) => kind === 'bar')
  const xSpan = dataSpan(plot, 'x')
  const ySpan = dataSpan(plot, 'y')
  const xLimits = viewLimits(xSpan, xScale, false)
  const yLimits: [number, number] =
    plot.yLimits === undefined ? viewLimits(ySpan, yScale, hasBars) : [plot.yLimits[0], plot.yLimits[1]]

  axis.set_xlim(xLimits)
  axis.set_ylim(yLimits)

  if (plot.aspect === 'equal') {
    axis.set_aspect('equal')
    axis.set_anchor([0.5, 1])
  }

  const xs = plot.series.flatMap(({ x }) => x)
  const barSpan = hasBars
    ? { low: xs.reduce((a, b) => Math.min(a, b)), high: xs.reduce((a, b) => Math.max(a, b)) }
    : xSpan
  const xTicks = plot.xTicks ?? rangeFrameTicks(barSpan, xScale, xs).map(labelled)
  const yTicks =
    plot.yTicks ?? rangeFrameTicks(ySpan, yScale, hasBars ? [] : plot.series.flatMap(({ y }) => y)).map(labelled)
  const yTickValues = yTicks.map(({ value }) => value)

  axis.set_xticks(xTicks.map(({ value }) => value))
  axis.set_xticklabels(xTicks.map(({ label }) => label))
  axis.set_yticks(yTickValues)
  axis.set_yticklabels(yTicks.map(({ label }) => label))
  axis.tick_params({ which: 'minor', length: 0 })

  const frame = { colors: tones.frame, linewidth: axis.theme.axes.linewidthPt, clip_on: false, zorder: 1 }

  axis.hlines(yLimits[0], xSpan.low, xSpan.high, frame)

  if (hasBars) {
    // Bars carry their own length; a white grid through them replaces the vertical frame (VDQI p.128).
    axis.tick_params({ axis: 'y', length: 0 })
    const referenced = new Set((plot.references ?? []).filter(({ axis: on }) => on === 'y').map(({ value }) => value))
    const inner = yTickValues.filter((value) => value > yLimits[0] && value < ySpan.high && !referenced.has(value))

    if (inner.length > 0) {
      axis.hlines(inner, xLimits[0], xLimits[1], { colors: tones.paper, linewidth: 1.1, zorder: 2.5 })
    }
  } else {
    axis.vlines(xLimits[0], ySpan.low, ySpan.high, frame)
  }

  for (const [index, band] of (plot.bands ?? []).entries()) {
    axis.fill_between(band.x, band.lower, band.upper, { color: `C${band.colorIndex ?? index}`, alpha: 0.14 })
  }

  for (const reference of plot.references ?? []) {
    const line = { color: tones.frame, linewidth: 0.8, zorder: 2.6 }
    const note = { color: tones.muted, fontsize: 8 }

    if (reference.axis === 'y') {
      axis.axhline(reference.value, { ...line, linestyle: '--' })

      if (reference.label === undefined) {
        continue
      }

      axis.annotate(reference.label, [0, reference.value], {
        ...note,
        xycoords: ['axes fraction', 'data'],
        xytext: [3, 3],
        textcoords: 'offset points',
        ha: 'left',
        va: 'bottom',
      })
    } else {
      axis.axvline(reference.value, { ...line, linestyle: '--' })

      if (reference.label === undefined) {
        continue
      }

      const low = reference.labelPosition === 'low'

      axis.annotate(reference.label, [reference.value, low ? 0 : 1], {
        ...note,
        xycoords: ['data', 'axes fraction'],
        xytext: [4, low ? 4 : -2],
        textcoords: 'offset points',
        ha: 'left',
        va: low ? 'bottom' : 'top',
      })
    }
  }

  for (const note of plot.notes ?? []) {
    const { offset, ha, va } = NOTE_PLACEMENTS[note.placement ?? 'above']
    const leader = note.leader !== false

    axis.annotate(note.text, [note.x, note.y], {
      xytext: leader ? offset : offset.map((value) => value * 0.4),
      textcoords: 'offset points',
      ha,
      va,
      color: note.colorIndex === undefined ? tones.text : `C${note.colorIndex}`,
      fontsize: 8.5,
      ...(leader
        ? { arrowprops: { arrowstyle: '-', color: tones.muted, linewidth: 0.6, shrinkA: 1, shrinkB: 3 } }
        : {}),
    })
  }

  axis.set_title(titleWidthPt === undefined ? plot.title : wrapTitle(plot.title, titleWidthPt, 12), { pad: 26 })
  axis.annotate(plot.yLabel, [0, 1], {
    xycoords: 'axes fraction',
    xytext: [0, 9],
    textcoords: 'offset points',
    ha: 'left',
    va: 'bottom',
    color: tones.muted,
    fontsize: 9,
  })
  axis.set_xlabel(plot.xLabel)

  if (
    (plot.series.length > 1 || (plot.bands ?? []).some(({ label }) => label !== undefined)) &&
    plot.legend !== false
  ) {
    return labelSeries(axis, plot, xLimits, yLimits, axesHeightPt)
  }

  return 0
}

/** Direct labels at the end of each series replace the legend (VDQI p.183). */
function labelSeries(
  axis: Axes,
  plot: Plot,
  xLimits: readonly [number, number],
  yLimits: readonly [number, number],
  axesHeightPt: number,
): number {
  const xScale = plot.xScale ?? 'linear'
  const yScale = plot.yScale ?? 'linear'
  const bands: readonly Series[] = (plot.bands ?? []).flatMap((band, index) =>
    band.label === undefined
      ? []
      : [
          {
            label: band.label,
            x: band.x,
            y: band.x.map((_, at) => (band.lower[at] + band.upper[at]) / 2),
            colorIndex: band.colorIndex ?? index,
          },
        ],
  )
  const named = plot.series.length > 1 ? plot.series : []
  const ends = [...named, ...bands].map((series, index) => {
    let at = series.x.indexOf(Math.max(...series.x))
    const peak = series.y.indexOf(Math.max(...series.y))
    const fraction = (value: number): number =>
      axisFraction(yScale === 'log' && value <= 0 ? yLimits[0] : value, yLimits, yScale)
    const start = series.x.indexOf(Math.min(...series.x))
    const atPeak =
      isLine(series) &&
      series.x.length > 30 &&
      fraction(series.y[at]) < 0.12 &&
      fraction(series.y[start]) < 0.12 &&
      fraction(series.y[peak]) > 0.3

    if (atPeak) {
      at = peak
    }

    const x = series.x[at]
    const y = series.y[at]

    return {
      atPeak,
      series,
      color: colorOf(series, index),
      x,
      y,
      xFraction: axisFraction(x, xLimits, xScale),
      yFraction: fraction(y),
    }
  })
  const margin = ends.filter(({ xFraction, atPeak }) => !atPeak && xFraction > 0.86)
  const placed = spread(
    margin.map(({ yFraction }) => yFraction),
    LABEL_GAP_PT / axesHeightPt,
  )

  for (const [index, end] of margin.entries()) {
    axis.annotate(end.series.label, [1, placed[index]], {
      xycoords: 'axes fraction',
      xytext: [6, 0],
      textcoords: 'offset points',
      ha: 'left',
      va: 'center',
      color: end.color,
      fontsize: 9,
    })
  }

  for (const end of ends.filter((candidate) => !margin.includes(candidate))) {
    axis.annotate(end.series.label, [end.x, end.y], {
      xytext: end.atPeak ? [4, 6] : [7, 2],
      textcoords: 'offset points',
      ha: 'left',
      va: end.atPeak ? 'bottom' : 'center',
      color: end.color,
      fontsize: 9,
    })
  }

  const longest = Math.max(0, ...margin.map(({ series }) => series.label.length))

  return longest === 0 ? 0 : (6 + longest * 9 * 0.56) / 72
}

/** Draw one demo figure with mpl. Pure: the caller supplies the style sheets, so Bun, Node, and browsers share it. */
export interface FigureLayout {
  /** Panels per row. The default puts an even number of panels side by side. */
  readonly columns?: 1 | 2
  /**
   * Draw a comparison figure's two metrics one above the other instead of side
   * by side. The docs site stacks them on a phone, where two columns leave no
   * room for a row label and its value.
   */
  readonly stackedMetrics?: boolean
  /**
   * Figure width in inches. The defaults are the README PNG sizes; the docs site
   * passes a narrower width to draw the variant it shows on a phone.
   */
  readonly width?: number
}

export function figureOf(spec: Figure, styles: string | readonly string[], layout: FigureLayout = {}): MplFigure {
  if ('metrics' in spec) {
    return comparisonFigure(spec, styles, layout)
  }

  const columns = layout.columns ?? (spec.plots.length % 2 === 0 ? 2 : 1)
  const rows = Math.ceil(spec.plots.length / columns)
  const rowHeight = 3.7
  const width = layout.width ?? (columns === 1 ? 7.6 : 11)
  // A figure only wraps its titles when the caller sets a width, so the README PNGs stay as they were drawn.
  const titleWidthPt = layout.width === undefined ? undefined : width * 72 - TITLE_INSET_PT
  const [figure, axes] = subplots(rows, columns, {
    squeeze: false,
    style: styles,
    rc: { 'figure.figsize': [width, rows * rowHeight], 'figure.dpi': 140 },
  })

  let labelMargin = 0

  for (const [index, axis] of axes.flat().entries()) {
    labelMargin = Math.max(labelMargin, drawPlot(axis, spec.plots[index], rowHeight * 72 * AXES_SHARE, titleWidthPt))
  }

  figure.tight_layout({ pad: 1.2, w_pad: 2.4, h_pad: 1.6 })
  reserveDirectLabelMargin(figure, columns, width, labelMargin)
  return figure
}

function reserveDirectLabelMargin(figure: MplFigure, columns: number, width: number, labelMargin: number): void {
  if (labelMargin === 0) {
    return
  }

  const { left, right, wspace } = figure.subplotpars
  const span = (right - left) * width
  const axesWidth = span / (columns + (columns - 1) * wspace)
  const gap = wspace * axesWidth + labelMargin
  const nextRight = right - labelMargin / width
  const nextAxes = ((nextRight - left) * width - (columns - 1) * gap) / columns

  figure.subplots_adjust({ right: nextRight, wspace: columns > 1 ? gap / nextAxes : wspace })
}

function comparisonFigure(
  spec: ComparisonFigure,
  styles: string | readonly string[],
  layout: FigureLayout = {},
): MplFigure {
  const positions = spec.rows.map((_, index) => spec.rows.length - 1 - index)
  const plotted = spec.metrics.some((metric) => 'plot' in metric)
  const rowHeight = Math.max(plotted ? 4 : 0, 2.4 + 0.32 * spec.rows.length)
  const stacked = layout.stackedMetrics ?? false
  const width = layout.width ?? 10.6
  // A figure only wraps its titles when the caller sets a width, so the README PNGs stay as they were drawn.
  const titleWidthPt = layout.width === undefined ? undefined : width * 72 - TITLE_INSET_PT
  const rows = stacked ? 2 : 1
  const columns = stacked ? 1 : 2

  let labelMargin = 0
  const [figure, grid] = subplots(rows, columns, {
    squeeze: false,
    style: styles,
    rc: {
      'figure.figsize': [width, rows * rowHeight],
      'figure.dpi': 160,
      'ytick.major.size': 0,
    },
  })

  for (const [index, axis] of grid.flat().entries()) {
    const metric = spec.metrics[index]

    if ('plot' in metric) {
      labelMargin = drawPlot(axis, metric.plot, rowHeight * 72 * AXES_SHARE, titleWidthPt)
      continue
    }

    const tones = tonesOf(axis)
    const { title, unit, ticks, scale } = metric
    const min = ticks[0]
    const max = ticks[ticks.length - 1]
    const right = scale === 'log' ? max * (max / min) ** 0.29 : max + (max - min) * 0.29
    // A figure title takes the top of the canvas, so a panel title under it is small and muted.
    const titled = spec.title === undefined

    axis.set_title(
      titleWidthPt === undefined ? title : wrapTitle(title, titleWidthPt, titled ? 12 : 10.5),
      titled ? { pad: plotted ? 26 : 12 } : { pad: 12, fontsize: 10.5, color: tones.muted },
    )
    axis.set_xlabel(unit)
    axis.set_xscale(scale ?? 'linear')
    axis.set_xlim([min, right])
    axis.set_ylim([-0.65, spec.rows.length - 0.35])
    axis.set_xticks(ticks)
    axis.set_xticklabels(ticks.map(formatValue))
    axis.tick_params({ which: 'minor', length: 0 })
    axis.set_yticks(positions)
    axis.tick_params({ axis: 'y', pad: 10 })
    const showMethods = stacked || index === 0 || 'plot' in spec.metrics[0]

    axis.set_yticklabels(spec.rows.map(({ method }) => (showMethods ? method : '')))
    axis.hlines(-0.65, min, max, { colors: tones.frame, linewidth: axis.theme.axes.linewidthPt, clip_on: false })
    // A dot plot: one hue for every row, since the row label already names the method (VDQI p.183).
    const best = Math.min(...spec.rows.map(({ values }) => values[index].value))

    for (const [row, { method, values }] of spec.rows.entries()) {
      const { value, label } = values[index]
      const y = positions[row]
      const accent = spec.highlight === undefined ? value === best : method === spec.highlight
      const color = accent ? 'C0' : tones.muted

      axis.hlines(y, min, value, { colors: tones.frame, linewidth: 0.6, linestyles: ':' })
      axis.scatter([value], [y], { color, s: 30, clip_on: false, zorder: 3 })
      axis.annotate(label, [value, y], {
        xytext: [8, 0],
        textcoords: 'offset points',
        ha: 'left',
        va: 'center',
        color: accent ? 'C0' : tones.text,
        fontsize: 10,
        fontweight: accent ? 'semibold' : 'normal',
      })
    }
  }

  figure.tight_layout({ pad: 1.2, w_pad: 2.4, h_pad: stacked ? 3.2 : 1.6 })
  reserveDirectLabelMargin(figure, columns, width, labelMargin)

  if (spec.title !== undefined) {
    const title = titleWidthPt === undefined ? spec.title : wrapTitle(spec.title, (width - 28 / 72) * 72, 12.5)
    // Each wrapped line needs its own leading above the first panel.
    const headroom = 0.42 + (title.split('\n').length - 1) * ((12.5 * 1.25) / 72)
    const height = rows * rowHeight

    figure.subplots_adjust({ top: figure.subplotpars.top - headroom / height })
    const [first] = grid.flat()

    first.annotate(title, [14 / 72 / width, 1 - 12 / 72 / height], {
      xycoords: 'figure fraction',
      ha: 'left',
      va: 'top',
      fontsize: 12.5,
      fontweight: 'semibold',
      color: first.theme.axes.titleColor.color.hex,
    })
  }

  return figure
}
