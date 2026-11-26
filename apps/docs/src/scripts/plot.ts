/**
 * A small SVG plot renderer, so a page can show measured numbers without a
 * charting dependency, a canvas, or a client-side framework. Two shapes cover
 * everything in these docs: a bar chart with a min–max whisker per row, and a
 * line plot over a numeric x axis.
 */

export type Scale = 'linear' | 'log'

export interface PlotPoint {
  readonly x: number
  readonly y: number
}

export interface PlotSeries {
  readonly label: string
  readonly color?: string
  readonly points: readonly PlotPoint[]
}

export interface LinePlotSpec {
  readonly kind: 'line'
  readonly xLabel: string
  readonly yLabel: string
  readonly xScale?: Scale
  readonly yScale?: Scale
  readonly series: readonly PlotSeries[]
  readonly unit?: NumberUnit
}

export interface BarRow {
  readonly label: string
  readonly value: number
  readonly min?: number
  readonly max?: number
  /** Grey the row: a reference implementation, or a number the page does not recommend. */
  readonly muted?: boolean
}

export interface BarPlotSpec {
  readonly kind: 'bars'
  readonly valueLabel: string
  readonly rows: readonly BarRow[]
  readonly scale?: Scale
  readonly unit?: NumberUnit
}

export type PlotSpec = LinePlotSpec | BarPlotSpec

export type NumberUnit = 'milliseconds' | 'count' | 'ratio' | 'bytes' | 'per-operation'

const svgNamespace = 'http://www.w3.org/2000/svg'

const accents = ['var(--sl-color-accent)', 'var(--kx-time)', 'var(--kx-space)', 'var(--kx-pass)', 'var(--kx-warn)']

export function formatNumber(value: number, unit: NumberUnit = 'count'): string {
  if (!Number.isFinite(value)) {
    return String(value)
  }

  switch (unit) {
    case 'milliseconds': {
      return `${value < 1 ? value.toPrecision(3) : value.toFixed(2)} ms`
    }

    case 'bytes': {
      return formatBytes(value)
    }

    case 'ratio': {
      return `${value.toFixed(2)}×`
    }

    case 'per-operation': {
      return value.toFixed(1)
    }

    default: {
      return new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(value)
    }
  }
}

function formatBytes(value: number): string {
  const units = ['B', 'KB', 'MB', 'GB']

  let scaled = value
  let unit = 0

  while (scaled >= 1024 && unit < units.length - 1) {
    scaled /= 1024
    unit += 1
  }

  return `${scaled < 10 ? scaled.toFixed(2) : scaled.toFixed(1)} ${units[unit]}`
}

function element<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attributes: Record<string, string | number> = {},
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(svgNamespace, tag)

  for (const [key, value] of Object.entries(attributes)) {
    node.setAttribute(key, String(value))
  }

  return node
}

/** Log scales cannot take 0; clamp to a tenth of the smallest positive value. */
function makeScale(spec: Scale | undefined, minimum: number): (value: number) => number {
  if (spec === 'log') {
    const low = Math.max(minimum, Number.MIN_VALUE)

    return (value) => Math.log10(Math.max(value, low))
  }

  return (value) => value
}

function niceTicks(minimum: number, maximum: number, count: number, scale: Scale | undefined): number[] {
  if (scale === 'log') {
    const low = Math.floor(Math.log10(Math.max(minimum, Number.MIN_VALUE)))
    const high = Math.ceil(Math.log10(Math.max(maximum, Number.MIN_VALUE)))
    const step = Math.max(1, Math.ceil((high - low) / count))
    const ticks: number[] = []

    for (let exponent = low; exponent <= high; exponent += step) {
      ticks.push(10 ** exponent)
    }

    return ticks
  }

  const span = maximum - minimum

  if (span === 0) {
    return [minimum]
  }

  const rough = span / count
  const magnitude = 10 ** Math.floor(Math.log10(rough))
  const normalized = rough / magnitude
  const step = magnitude * (normalized >= 5 ? 5 : normalized >= 2 ? 2 : 1)
  const ticks: number[] = []

  for (let value = Math.ceil(minimum / step) * step; value <= maximum + step * 1e-6; value += step) {
    ticks.push(value)
  }

  return ticks
}

export function renderBarPlot(container: HTMLElement, spec: BarPlotSpec): void {
  const rows = spec.rows
  const width = 680
  const rowHeight = 27
  const padding = { top: 8, right: 112, bottom: 36, left: 172 }
  const labelWidth = padding.left
  const plotWidth = width - padding.left - padding.right
  const height = padding.top + rows.length * rowHeight + padding.bottom
  const unit = spec.unit ?? 'milliseconds'
  const values = rows
    .flatMap((row) => [row.value, row.min ?? row.value, row.max ?? row.value])
    .filter((value) => value > 0)
  const maximum = values.length === 0 ? 1 : Math.max(...values)
  const minimum = values.length === 0 ? 0 : Math.min(...values)
  const transform = makeScale(spec.scale, minimum * 0.5)
  const lowEdge = spec.scale === 'log' ? transform(minimum * 0.5) : 0
  const highEdge = transform(maximum)
  const position = (value: number): number => ((transform(value) - lowEdge) / (highEdge - lowEdge || 1)) * plotWidth
  const svg = element('svg', {
    viewBox: `0 0 ${width} ${height}`,
    role: 'img',
    'aria-label': `${spec.valueLabel}. ${rows.map((row) => `${row.label}: ${formatNumber(row.value, unit)}`).join('. ')}`,
  })

  for (const tick of niceTicks(spec.scale === 'log' ? minimum * 0.5 : 0, maximum, 4, spec.scale)) {
    const x = padding.left + position(tick)

    svg.append(element('line', { x1: x, y1: padding.top, x2: x, y2: height - padding.bottom, class: 'kx-plot__grid' }))
    const label = element('text', {
      x,
      y: height - padding.bottom + 14,
      class: 'kx-plot__label',
      'text-anchor': 'middle',
    })

    label.textContent = formatNumber(tick, unit)
    svg.append(label)
  }

  rows.forEach((row, index) => {
    const y = padding.top + index * rowHeight + rowHeight / 2
    const barHeight = rowHeight - 11
    const value = Math.max(row.value, spec.scale === 'log' ? minimum * 0.5 : 0)
    const barWidth = Math.max(position(value), 1.5)
    const label = element('text', {
      x: labelWidth - 10,
      y: y + 3.5,
      class: 'kx-plot__series-label',
      'text-anchor': 'end',
    })

    label.textContent = row.label
    svg.append(label)

    svg.append(
      element('rect', {
        x: padding.left,
        y: y - barHeight / 2,
        width: barWidth,
        height: barHeight,
        rx: 2,
        class: row.muted === true ? 'kx-plot__bar kx-plot__bar--baseline' : 'kx-plot__bar',
      }),
    )

    let labelAnchor = padding.left + barWidth

    if (row.min !== undefined && row.max !== undefined && row.max > row.min) {
      const from = padding.left + position(row.min)
      const to = padding.left + position(row.max)

      labelAnchor = Math.max(labelAnchor, to)

      svg.append(
        element('line', {
          x1: from,
          y1: y,
          x2: to,
          y2: y,
          class: 'kx-plot__range',
        }),
      )

      for (const x of [from, to]) {
        svg.append(element('line', { x1: x, y1: y - 4, x2: x, y2: y + 4, class: 'kx-plot__range' }))
      }
    }

    const text = element('text', {
      x: labelAnchor + 10,
      y: y + 3.5,
      class: 'kx-plot__value',
    })

    text.textContent = formatNumber(row.value, unit)
    svg.append(text)
  })

  svg.append(
    element('line', {
      x1: padding.left,
      y1: padding.top,
      x2: padding.left,
      y2: height - padding.bottom,
      class: 'kx-plot__axis',
    }),
  )

  const axisLabel = element('text', {
    x: padding.left + plotWidth / 2,
    y: height - 2,
    class: 'kx-plot__label',
    'text-anchor': 'middle',
  })

  axisLabel.textContent = spec.scale === 'log' ? `${spec.valueLabel} (log scale)` : spec.valueLabel
  svg.append(axisLabel)

  container.replaceChildren(svg)
}

export function renderLinePlot(container: HTMLElement, spec: LinePlotSpec): void {
  const width = 680
  const height = 300
  const padding = { top: 12, right: 20, bottom: 40, left: 56 }
  const plotWidth = width - padding.left - padding.right
  const plotHeight = height - padding.top - padding.bottom
  const unit = spec.unit ?? 'count'
  const points = spec.series.flatMap((series) => series.points)

  if (points.length === 0) {
    container.replaceChildren()
    return
  }

  const xValues = points.map((point) => point.x)
  const yValues = points.map((point) => point.y).filter((value) => value > 0)
  const xMinimum = Math.min(...xValues)
  const xMaximum = Math.max(...xValues)
  const yMinimum = Math.min(...yValues)
  const yMaximum = Math.max(...yValues)
  const xTransform = makeScale(spec.xScale, xMinimum)
  const yTransform = makeScale(spec.yScale, yMinimum)
  const xLow = spec.xScale === 'log' ? xTransform(xMinimum) : xMinimum
  const xHigh = spec.xScale === 'log' ? xTransform(xMaximum) : xMaximum
  const yLow = spec.yScale === 'log' ? yTransform(yMinimum) : 0
  const yHigh = spec.yScale === 'log' ? yTransform(yMaximum) : yMaximum
  const xPosition = (value: number): number =>
    (((spec.xScale === 'log' ? xTransform(value) : value) - xLow) / (xHigh - xLow || 1)) * plotWidth
  const yPosition = (value: number): number =>
    plotHeight - (((spec.yScale === 'log' ? yTransform(value) : value) - yLow) / (yHigh - yLow || 1)) * plotHeight
  const svg = element('svg', {
    viewBox: `0 0 ${width} ${height}`,
    role: 'img',
    'aria-label': spec.series.map((series) => `${series.label}: ${series.points.length} points`).join('. '),
  })

  for (const tick of niceTicks(spec.yScale === 'log' ? yMinimum : 0, yMaximum, 4, spec.yScale)) {
    const y = padding.top + yPosition(tick)

    svg.append(element('line', { x1: padding.left, y1: y, x2: width - padding.right, y2: y, class: 'kx-plot__grid' }))
    const label = element('text', { x: padding.left - 8, y: y + 3.5, class: 'kx-plot__label', 'text-anchor': 'end' })

    label.textContent = formatNumber(tick, unit)
    svg.append(label)
  }

  for (const tick of niceTicks(spec.xScale === 'log' ? xMinimum : xMinimum, xMaximum, 5, spec.xScale)) {
    const x = padding.left + xPosition(tick)
    const label = element('text', {
      x,
      y: padding.top + plotHeight + 16,
      class: 'kx-plot__label',
      'text-anchor': 'middle',
    })

    label.textContent = new Intl.NumberFormat('en-US').format(tick)
    svg.append(label)
  }

  spec.series.forEach((series, index) => {
    const color = series.color ?? accents[index % accents.length] ?? accents[0]
    const sorted = series.points.toSorted((left, right) => left.x - right.x)
    const path = sorted
      .map((point, pointIndex) => {
        const x = padding.left + xPosition(point.x)
        const y = padding.top + yPosition(point.y)

        return `${pointIndex === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`
      })
      .join(' ')

    svg.append(
      element('path', {
        d: path,
        fill: 'none',
        stroke: color,
        'stroke-width': 2,
        'stroke-linejoin': 'round',
        'stroke-linecap': 'round',
      }),
    )

    for (const point of sorted) {
      const dot = element('circle', {
        cx: padding.left + xPosition(point.x),
        cy: padding.top + yPosition(point.y),
        r: 3,
        fill: color,
      })
      const title = element('title')

      title.textContent = `${series.label} · x ${point.x} · ${formatNumber(point.y, unit)}`
      dot.append(title)
      svg.append(dot)
    }
  })

  svg.append(
    element('line', {
      x1: padding.left,
      y1: padding.top + plotHeight,
      x2: width - padding.right,
      y2: padding.top + plotHeight,
      class: 'kx-plot__axis',
    }),
  )
  svg.append(
    element('line', {
      x1: padding.left,
      y1: padding.top,
      x2: padding.left,
      y2: padding.top + plotHeight,
      class: 'kx-plot__axis',
    }),
  )

  const xLabel = element('text', {
    x: padding.left + plotWidth / 2,
    y: height - 6,
    class: 'kx-plot__label',
    'text-anchor': 'middle',
  })

  xLabel.textContent = spec.xLabel
  svg.append(xLabel)

  const yLabel = element('text', {
    x: 12,
    y: padding.top + plotHeight / 2,
    class: 'kx-plot__label',
    'text-anchor': 'middle',
    transform: `rotate(-90 12 ${padding.top + plotHeight / 2})`,
  })

  yLabel.textContent = spec.yLabel
  svg.append(yLabel)

  container.replaceChildren(svg)

  if (spec.series.length > 1) {
    const legend = document.createElement('div')

    legend.className = 'kx-plot__legend'

    spec.series.forEach((series, index) => {
      const item = document.createElement('span')
      const swatch = document.createElement('span')

      swatch.className = 'kx-plot__swatch'
      swatch.style.background = series.color ?? accents[index % accents.length] ?? accents[0] ?? ''
      item.append(swatch, document.createTextNode(series.label))
      legend.append(item)
    })

    container.append(legend)
  }
}

export function renderPlot(container: HTMLElement, spec: PlotSpec): void {
  if (spec.kind === 'bars') {
    renderBarPlot(container, spec)
  } else {
    renderLinePlot(container, spec)
  }
}
