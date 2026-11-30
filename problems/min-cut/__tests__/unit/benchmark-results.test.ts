import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'bun:test'
import { FailureProbability, estimateKargerSteinTrials, estimateKargerTrials } from 'src'
import results from '../bench/results.json' with { type: 'json' }
import { type BenchmarkResults, benchmarkTables, layoutMeasurement, layoutSize, milliseconds } from '../bench/results'

const recorded: BenchmarkResults = results as BenchmarkResults
const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8')
const readme = read('../../README.md')

function normalizeTables(markdown: string): string {
  return markdown
    .split('\n')
    .map((line) =>
      line
        .split('|')
        .map((cell) => cell.trim().replace(/^-+(:?)$/, '-$1'))
        .join('|'),
    )
    .join('\n')
}

function slope(xs: readonly number[], ys: readonly number[]): number {
  const logX = xs.map(Math.log)
  const logY = ys.map(Math.log)
  const meanX = logX.reduce((sum, value) => sum + value, 0) / logX.length
  const meanY = logY.reduce((sum, value) => sum + value, 0) / logY.length

  let covariance = 0
  let variance = 0

  for (const [index, x] of logX.entries()) {
    covariance += (x - meanX) * (logY[index] - meanY)
    variance += (x - meanX) ** 2
  }

  return covariance / variance
}

describe('README benchmark figures come from results.json', () => {
  test('both tables match the recorded medians and ranges', () => {
    for (const table of benchmarkTables(recorded)) {
      expect(normalizeTables(readme)).toContain(normalizeTables(table))
    }
  })

  test('the README names the recorded machine and runtime', () => {
    const { cpu, os, runtime } = recorded.machine

    expect(readme).toContain(`${cpu}, ${os}, ${runtime}`)
  })

  test('per-run and layout ratios', () => {
    const { karger, kargerStein } = layoutSize(recorded)
    const ratio = Math.round(kargerStein.median / karger.median).toLocaleString('en-US')

    expect(readme).toContain(`One recursive run costs ${ratio} times as much as one classic trial`)
    const indexed = layoutMeasurement(recorded, 'indexed').median
    const against = (layout: string): string =>
      `${(layoutMeasurement(recorded, layout).median / indexed).toFixed(2)}× faster than \`${layout}\``

    expect(readme).toContain(`${against('struct-of-arrays')} and ${against('object')}`)
  })

  test('equal-confidence time and growth exponents', () => {
    const failure = FailureProbability.make(0.001)
    const sizes = recorded.sizes.map(({ vertexCount }) => vertexCount)
    const ratios = recorded.sizes.map(
      ({ vertexCount, karger, kargerStein }) =>
        (estimateKargerSteinTrials(vertexCount, failure) * kargerStein.median) /
        (estimateKargerTrials(vertexCount, failure) * karger.median),
    )

    expect(Math.min(...ratios)).toBeGreaterThan(1)
    expect(readme).toContain(
      `takes ${Math.round(Math.min(...ratios))}–${Math.round(Math.max(...ratios))}× longer with Karger–Stein`,
    )
    const classic = slope(
      sizes,
      recorded.sizes.map(({ karger }) => karger.median),
    ).toFixed(1)
    const recursive = slope(
      sizes,
      recorded.sizes.map(({ kargerStein }) => kargerStein.median),
    ).toFixed(1)

    expect(readme).toContain(`one classic trial grows as n^${classic} here`)
    expect(readme).toContain(`one recursive run as n^${recursive}`)
  })

  test('the problem index cites the recorded layout medians', () => {
    const indexed = milliseconds(layoutMeasurement(recorded, 'indexed').median)
    const object = milliseconds(layoutMeasurement(recorded, 'object').median)

    expect(read('../../../README.md')).toContain(`\`indexed\` layout ${indexed} ms against ${object} ms for \`object\``)
  })
})
