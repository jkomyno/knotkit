import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'bun:test'
import results from '../bench/results.json' with { type: 'json' }
import {
  type BenchmarkResults,
  type GraphResults,
  KRUSKAL_COLUMNS,
  PRIM_COLUMNS,
  benchmarkTables,
  fixtureGraphs,
  measurement,
  milliseconds,
} from '../bench/results'

const recorded: BenchmarkResults = results as BenchmarkResults
const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8')
const readme = read('../../README.md')
const fixtures = fixtureGraphs(recorded)
const largest = fixtures[fixtures.length - 1]

function normalizeTables(markdown: string): string {
  return markdown
    .split('\n')
    .map((line) =>
      line
        .split('|')
        .map((cell) => cell.trim().replace(/^-+:$/, '-:'))
        .join('|'),
    )
    .join('\n')
}

const median = (graph: GraphResults, row: string): number => measurement(graph, row).median
const sizes = (count: number, of: number): string => `${count} of ${of} sizes`

function times(ratios: readonly number[]): string {
  const low = Math.min(...ratios).toFixed(2)
  const high = Math.max(...ratios).toFixed(2)

  return low === high ? `${low}×` : `${low}–${high}×`
}

function fastest(graph: GraphResults, prefix: string, columns: readonly string[]): string {
  return columns.reduce((best, column) =>
    median(graph, `${prefix}${column}`) < median(graph, `${prefix}${best}`) ? column : best,
  )
}

describe('README benchmark figures come from results.json', () => {
  test('every benchmark table matches the recorded medians', () => {
    for (const table of benchmarkTables(recorded)) {
      expect(normalizeTables(readme)).toContain(normalizeTables(table))
    }
  })

  test('the README names the recorded machine and runtime', () => {
    const { cpu, os, runtime } = recorded.machine

    expect(readme).toContain(`${cpu}, ${os}, ${runtime}`)
  })

  test('Prim claims', () => {
    const slowest = fixtures.filter((graph) =>
      PRIM_COLUMNS.every((column) => median(graph, 'prim/k=2') >= median(graph, `prim/${column}`)),
    )

    expect(readme).toContain(`\`k=2\` is the slowest layout at ${sizes(slowest.length, fixtures.length)}`)

    const winsByK4 = fixtures.filter((graph) => fastest(graph, 'prim/', PRIM_COLUMNS) === 'k=4')

    expect(readme).toContain(`\`k=4\` has the lowest median at ${sizes(winsByK4.length, fixtures.length)}`)
    expect(readme).toContain(
      `${times(winsByK4.map((graph) => median(graph, 'prim/binary') / median(graph, 'prim/k=4')))} faster than \`binary\``,
    )
    expect(readme).toContain(
      `\`k=8\` takes ${times(winsByK4.map((graph) => median(graph, 'prim/k=8') / median(graph, 'prim/k=4')))} as long`,
    )
    const [smallest] = fixtures
    const smallMedians = PRIM_COLUMNS.map((column) => median(smallest, `prim/${column}`))
    const smallSpread = Math.round(100 * (Math.max(...smallMedians) / Math.min(...smallMedians) - 1))

    expect(readme).toContain(
      `within ${smallSpread}% of each other and \`${fastest(smallest, 'prim/', PRIM_COLUMNS)}\` has the lowest median`,
    )
  })

  test('Kruskal claims', () => {
    const winsByIndexed = fixtures.filter((graph) => fastest(graph, 'kruskal/', KRUSKAL_COLUMNS) === 'indexed')

    expect(readme).toContain(`\`indexed\` has the lowest median at ${sizes(winsByIndexed.length, fixtures.length)}`)
    const nextBest = fixtures.map(
      (graph) =>
        Math.min(median(graph, 'kruskal/object'), median(graph, 'kruskal/struct-of-arrays')) /
        median(graph, 'kruskal/indexed'),
    )

    expect(readme).toContain(`${times(nextBest)} ahead of the next layout`)
    expect(readme).toContain(
      `${times([median(largest, 'kruskal/object') / median(largest, 'kruskal/indexed')])} ahead of \`object\``,
    )
    const structOfArraysWins = fixtures.filter(
      (graph) => median(graph, 'kruskal/struct-of-arrays') < median(graph, 'kruskal/object'),
    )

    expect(readme).toContain(
      `\`struct-of-arrays\` is faster than \`object\` at ${sizes(structOfArraysWins.length, fixtures.length)}`,
    )
  })

  test('comparison-model claims', () => {
    const graphs = recorded.graphs
    const slowest = graphs.filter((graph) =>
      ['kruskal/indexed', 'boruvka'].every((row) => median(graph, 'certificate') > median(graph, row)),
    )

    expect(readme).toContain(`slowest of the three at ${slowest.length} of ${graphs.length} graphs`)
    expect(readme).toContain(
      `${times(graphs.map((graph) => median(graph, 'certificate') / median(graph, 'boruvka')))} Borůvka's time`,
    )
    expect(readme).toContain(
      `${times(graphs.map((graph) => median(graph, 'certificate') / median(graph, 'kruskal/indexed')))} Kruskal's`,
    )
    const boruvkaWins = graphs.filter((graph) => median(graph, 'boruvka') < median(graph, 'kruskal/indexed'))

    expect(readme).toContain(`Borůvka beats Kruskal at ${boruvkaWins.length} of ${graphs.length} graphs`)
  })

  test('naive baseline ratio', () => {
    const [graph] = fixtures.filter(({ rows }) => rows.naive !== undefined)
    const ratio = Math.round(median(graph, 'naive') / median(graph, 'kruskal/indexed'))

    expect(readme).toContain(`${ratio.toLocaleString('en-US')}× slower than Kruskal over the indexed layout`)
  })

  test('the problem indexes cite the recorded 100,000-vertex medians', () => {
    const kruskalClaim = `Kruskal over \`indexed\` takes ${milliseconds(median(largest, 'kruskal/indexed'))} ms against ${milliseconds(median(largest, 'kruskal/object'))} ms for \`object\``
    const primFastest = fastest(largest, 'prim/', PRIM_COLUMNS)
    const primClaim = `Prim with \`${primFastest}\` takes ${milliseconds(median(largest, `prim/${primFastest}`))} ms against ${milliseconds(median(largest, 'prim/binary'))} ms for \`binary\``

    expect(read('../../../README.md')).toContain(kruskalClaim)
    expect(read('../../../../README.md')).toContain(kruskalClaim.replace('`indexed`', 'the `indexed` disjoint set'))
    expect(read('../../../README.md')).toContain(primClaim)
  })
})
