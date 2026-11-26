export const RESULTS_URL: URL = new URL('./results.json', import.meta.url)

export interface Measurement {
  readonly median: number
  readonly low: number
  readonly high: number
}

export interface GraphResults {
  readonly name: string
  readonly source: 'fixture' | 'randomGraph'
  readonly vertexCount: number
  readonly edgeCount: number
  readonly iterationsPerRound: number
  readonly rows: Readonly<Record<string, Measurement>>
}

export interface BenchmarkResults {
  readonly command: string
  readonly machine: { readonly cpu: string; readonly os: string; readonly arch: string; readonly runtime: string }
  readonly statistic: string
  readonly rounds: number
  readonly graphs: readonly GraphResults[]
}

export const PRIM_COLUMNS: readonly string[] = ['binary', 'k=2', 'k=4', 'k=8']
export const KRUSKAL_COLUMNS: readonly string[] = ['indexed', 'object', 'struct-of-arrays']
const COMPARISON_COLUMNS = ['kruskal/indexed', 'boruvka', 'certificate']

const count = (value: number): string => value.toLocaleString('en-US').replaceAll(',', ' ')

export function milliseconds(value: number): string {
  return value.toFixed(2)
}

export function measurement(graph: GraphResults, row: string): Measurement {
  const value = graph.rows[row]

  if (value === undefined) {
    throw new Error(`${graph.name} has no ${row} measurement`)
  }

  return value
}

function markdownTable(header: readonly string[], body: readonly (readonly string[])[]): string {
  const widths = header.map((cell, column) => Math.max(cell.length, ...body.map((row) => row[column].length), 3))
  const line = (cells: readonly string[]): string =>
    `| ${cells.map((cell, column) => cell.padStart(widths[column])).join(' | ')} |`

  return [
    line(header),
    `| ${widths.map((width) => `${'-'.repeat(width - 1)}:`).join(' | ')} |`,
    ...body.map(line),
  ].join('\n')
}

function layoutTable(
  graphs: readonly GraphResults[],
  prefix: string,
  columns: readonly string[],
  label: (column: string) => string,
): string {
  return markdownTable(
    ['n', 'm', ...columns.map(label)],
    graphs.map((graph) => {
      const medians = columns.map((column) => measurement(graph, `${prefix}${column}`).median)
      const fastest = Math.min(...medians)

      return [
        count(graph.vertexCount),
        count(graph.edgeCount),
        ...medians.map((value) => (value === fastest ? `**${milliseconds(value)}**` : milliseconds(value))),
      ]
    }),
  )
}

export function fixtureGraphs(results: BenchmarkResults): readonly GraphResults[] {
  return results.graphs.filter(({ source }) => source === 'fixture')
}

/** The README's four benchmark tables, in README order. */
export function benchmarkTables(results: BenchmarkResults): readonly string[] {
  const fixtures = fixtureGraphs(results)
  const naive = fixtures.filter((graph) => graph.rows.naive !== undefined)

  return [
    layoutTable(fixtures, 'prim/', PRIM_COLUMNS, (column) => `\`${column}\``),
    layoutTable(fixtures, 'kruskal/', KRUSKAL_COLUMNS, (column) => `\`${column}\``),
    layoutTable(results.graphs, '', COMPARISON_COLUMNS, (column) => `\`${column.replace('/', ' / ')}\``),
    markdownTable(
      ['n', 'm', '`naive`'],
      naive.map((graph) => [
        count(graph.vertexCount),
        count(graph.edgeCount),
        milliseconds(measurement(graph, 'naive').median),
      ]),
    ),
  ]
}
