import type { ComparisonFigure, ComparisonValue } from './types'

const formatMilliseconds = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 3 }).format

export function solveTime(milliseconds: number): ComparisonValue {
  return {
    value: milliseconds,
    label:
      milliseconds >= 1 ? `${formatMilliseconds(milliseconds)} ms` : `${formatMilliseconds(milliseconds * 1000)} µs`,
  }
}

export function comparisonTable({ metrics, rows }: ComparisonFigure, columns: number): readonly string[] {
  const [left, right] = metrics
  const methodWidth = Math.max('Method'.length, ...rows.map(({ method }) => method.length))
  const leftWidth = Math.max(left.title.length, ...rows.map(({ values }) => values[0].label.length))
  const rightWidth = Math.max(right.title.length, ...rows.map(({ values }) => values[1].label.length))

  if (methodWidth + leftWidth + rightWidth + 4 > columns) {
    return rows.flatMap(({ method, values }) => [
      method,
      `  ${left.title}  ${values[0].label}`,
      `  ${right.title}  ${values[1].label}`,
    ])
  }

  return [
    `${'Method'.padEnd(methodWidth)}  ${left.title.padStart(leftWidth)}  ${right.title.padStart(rightWidth)}`,
    ...rows.map(
      ({ method, values }) =>
        `${method.padEnd(methodWidth)}  ${values[0].label.padStart(leftWidth)}  ${values[1].label.padStart(rightWidth)}`,
    ),
  ]
}
