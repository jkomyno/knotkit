/**
 * A small SVG plot renderer, so a page can show measured numbers without a
 * charting dependency, a canvas, or a client-side framework: a bar chart with a
 * min–max whisker per row.
 */

type Scale = 'linear' | 'log'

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

export type NumberUnit = 'milliseconds' | 'count' | 'ratio' | 'bytes' | 'per-operation'

const svgNamespace = 'http://www.w3.org/2000/svg'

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
